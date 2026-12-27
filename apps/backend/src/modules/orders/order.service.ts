import { createHash } from "node:crypto";
import type { ClientSession } from "mongoose";
import {
  ErrorCode,
  type CancelOrderInput,
  type ConfirmOrderInput,
  type FulfilOrderInput,
  type RejectOrderInput,
  type SubmitCustomerOrderInput,
  type UpdateOrderStatusInput,
  type UpsertCartInput,
} from "@retail/shared";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import { UserModel } from "../auth/user.model.js";
import { BranchModel } from "../business/branch.model.js";
import { BusinessModel } from "../business/business.model.js";
import {
  BranchPriceOverrideModel,
  ProductModel,
  ProductVariantModel,
  UnitConversionModel,
  UnitModel,
} from "../catalog/catalog.models.js";
import type { CustomerService } from "../customers/customer.service.js";
import type { InventoryService } from "../inventory/inventory.service.js";
import { AccountCode, type AccountingService } from "../accounting/accounting.service.js";
import { StockReservationModel } from "../inventory/inventory.models.js";
import {
  addQuantities,
  compareQuantities,
  divideQuantities,
  multiplyQuantities,
  proportionalMinor,
  subtractQuantities,
  taxMinorFromRate,
  totalCostMinor,
} from "../inventory/quantity.js";
import { CounterModel } from "../sales/sale.models.js";
import { CartModel, CustomerOrderModel, OrderFulfilmentModel } from "./order.models.js";
import { recordOrderChange } from "../notifications/domainEvents.js";

type BranchScope = string[];

const fulfilableStatuses = new Set(["confirmed", "processing", "ready", "out_for_delivery", "partially_fulfilled"]);
const cancellableStatuses = new Set([
  "pending",
  "confirmed",
  "processing",
  "ready",
  "out_for_delivery",
  "partially_fulfilled",
]);

export class OrderService {
  constructor(
    private readonly inventory: InventoryService,
    private readonly customers: CustomerService,
    private readonly accounting: AccountingService,
  ) {}

  async getCart(userId: string, businessId: string) {
    await this.requirePublicBusiness(businessId);
    const cart = await CartModel.findOne({ userId, businessId });
    return this.toPublicCart(cart, businessId);
  }

  async upsertCart(userId: string, businessId: string, input: UpsertCartInput) {
    await this.requirePublicBusiness(businessId);
    if (input.branchId) {
      const branch = await BranchModel.findOne({ _id: input.branchId, businessId, status: "active" });
      if (!branch) throw new AppError(ErrorCode.NOT_FOUND, "Branch was not found");
    }
    for (const line of input.lines) {
      await this.requireSellableVariant(businessId, line.variantId);
    }
    const cart = await CartModel.findOneAndUpdate(
      { userId, businessId },
      {
        $set: {
          lines: input.lines,
          ...(input.branchId ? { branchId: input.branchId } : {}),
        },
      },
      { upsert: true, returnDocument: "after" },
    );
    return this.toPublicCart(cart, businessId);
  }

  async submit(
    userId: string,
    user: { id: string; name: string; email: string | null; phone: string | null },
    input: SubmitCustomerOrderInput,
  ) {
    const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    if (input.idempotencyKey) {
      const existing = await CustomerOrderModel.findOne({ userId, idempotencyKey: input.idempotencyKey });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
        }
        return this.toPublicOrder(existing as never);
      }
    }

    const business = await BusinessModel.findOne({ slug: input.slug, status: { $nin: ["suspended", "cancelled"] } });
    if (!business) throw new AppError(ErrorCode.NOT_FOUND, "Shop was not found");
    const businessId = business._id.toString();
    const branch = await BranchModel.findOne({ _id: input.branchId, businessId, status: "active" });
    if (!branch) throw new AppError(ErrorCode.NOT_FOUND, "Branch was not found");
    const deliverySettings = {
      pickupEnabled: business.settings?.delivery?.pickupEnabled ?? true,
      deliveryEnabled: business.settings?.delivery?.deliveryEnabled ?? true,
      feeMinor: business.settings?.delivery?.feeMinor ?? 0,
      freeAboveMinor: business.settings?.delivery?.freeAboveMinor ?? null,
    };
    if (input.fulfilmentType === "pickup" && !deliverySettings.pickupEnabled) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Pickup is not available for this shop");
    }
    if (input.fulfilmentType === "delivery" && !deliverySettings.deliveryEnabled) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Delivery is not available for this shop");
    }

    const cart = await CartModel.findOne({ userId, businessId });
    const lines =
      input.lines ??
      cart?.lines.map((line) => ({
        variantId: line.variantId.toString(),
        quantity: line.quantity,
        ...(line.unitId ? { unitId: line.unitId.toString() } : {}),
      }));
    if (!lines || lines.length === 0) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "The cart is empty");
    }

    const profile = await this.customers.ensureLinkedProfile(businessId, user);
    const taxRateBps = business.settings?.taxRateBps ?? 0;
    const priced = await this.priceLines(businessId, input.branchId, lines, taxRateBps);
    const reservationMinutes = business.settings?.reservationMinutes ?? 30;
    const expiresAt = new Date(Date.now() + reservationMinutes * 60_000);
    const subtotalMinor = priced.reduce((sum, line) => sum + line.grossMinor, 0);
    const taxMinor = priced.reduce((sum, line) => sum + line.taxMinor, 0);
    const goodsMinor = priced.reduce((sum, line) => sum + line.lineTotalMinor, 0);
    const deliveryFeeMinor = this.deliveryFeeFor(input.fulfilmentType, goodsMinor, deliverySettings);
    const totalMinor = goodsMinor + deliveryFeeMinor;

    const order = await withTransaction(async (session) => {
      const orderNumber = await this.nextOrderNumber(businessId, session);
      const [created] = await CustomerOrderModel.create(
        [
          {
            businessId,
            branchId: input.branchId,
            customerId: profile.id,
            userId,
            orderNumber,
            status: "pending",
            paymentStatus: "unpaid",
            fulfilmentType: input.fulfilmentType,
            paymentIntent: input.paymentIntent,
            lines: priced.map((line) => ({
              ...line,
              reservedQuantity: line.trackInventory ? line.baseQuantity : "0",
              fulfilledQuantity: "0",
              cancelledQuantity: "0",
              postedMinor: 0,
              cogsMinor: 0,
            })),
            subtotalMinor,
            taxMinor,
            deliveryFeeMinor,
            deliveryFeePostedMinor: 0,
            totalMinor,
            postedMinor: 0,
            paidMinor: 0,
            refundedMinor: 0,
            cogsMinor: 0,
            statusHistory: [
              {
                from: "pending",
                to: "pending",
                actorId: userId,
                reason: "Order submitted",
                createdAt: new Date(),
              },
            ],
            expiresAt,
            ...(input.deliveryAddress ? { deliveryAddress: input.deliveryAddress } : {}),
            ...(input.deliveryContactName ? { deliveryContactName: input.deliveryContactName } : {}),
            ...(input.deliveryContactPhone ? { deliveryContactPhone: input.deliveryContactPhone } : {}),
            ...(input.note ? { note: input.note } : {}),
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey, requestHash } : {}),
          },
        ],
        { session },
      );
      if (!created) throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create order");

      for (const [index, line] of priced.entries()) {
        if (!line.trackInventory) continue;
        const reservationId = await this.inventory.reserveForOrder({
          businessId,
          branchId: input.branchId,
          variantId: line.variantId,
          quantity: line.baseQuantity,
          actorId: userId,
          orderId: created._id.toString(),
          expiresAt,
          session,
        });
        const orderLine = created.lines[index];
        if (orderLine) orderLine.reservationId = reservationId as never;
      }
      await created.save({ session });
      await CartModel.updateOne({ userId, businessId }, { $set: { lines: [] } }, { session });
      await recordOrderChange(created as never, "created", session);
      return created;
    });

    return this.toPublicOrder(order as never);
  }

  async listMine(userId: string, page: number, limit: number) {
    const filter = { userId };
    const [total, orders] = await Promise.all([
      CustomerOrderModel.countDocuments(filter),
      CustomerOrderModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ]);
    return { total, orders: orders.map((order) => this.toPublicOrder(order as never)) };
  }

  async getMine(userId: string, orderId: string) {
    const order = await CustomerOrderModel.findOne({ _id: orderId, userId });
    if (!order) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
    return this.toPublicOrder(order as never);
  }

  async listStaff(
    businessId: string,
    allowedBranchIds: BranchScope,
    status: string | undefined,
    branchId: string | undefined,
    page: number,
    limit: number,
  ) {
    if (branchId) this.assertBranch(allowedBranchIds, branchId);
    const filter: Record<string, unknown> = { businessId };
    if (status) filter.status = status;
    if (branchId) filter.branchId = branchId;
    else if (allowedBranchIds.length > 0) filter.branchId = { $in: allowedBranchIds };
    const [total, orders] = await Promise.all([
      CustomerOrderModel.countDocuments(filter),
      CustomerOrderModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ]);
    return { total, orders: orders.map((order) => this.toPublicOrder(order as never)) };
  }

  async getStaff(businessId: string, orderId: string, allowedBranchIds: BranchScope) {
    const order = await this.requireOrder(businessId, orderId);
    this.assertBranch(allowedBranchIds, order.branchId.toString());
    return this.toPublicOrder(order as never);
  }

  async confirm(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    orderId: string,
    input: ConfirmOrderInput,
  ) {
    const order = await this.requireOrder(businessId, orderId);
    this.assertBranch(allowedBranchIds, order.branchId.toString());
    if (order.status !== "pending") {
      throw new AppError(ErrorCode.CONFLICT, "Only a pending order can be confirmed");
    }
    await withTransaction(async (session) => {
      const current = await CustomerOrderModel.findOne({ _id: orderId, businessId, status: "pending" }).session(session);
      if (!current) throw new AppError(ErrorCode.CONFLICT, "Only a pending order can be confirmed");
      await this.inventory.disableOrderReservationExpiry(orderId, session);
      this.pushHistory(current as never, actorId, "confirmed", input.reason ?? "Order confirmed");
      current.status = "confirmed";
      current.set("expiresAt", undefined);
      await current.save({ session });
      await recordOrderChange(current as never, "status", session);
    });
    return this.getStaff(businessId, orderId, allowedBranchIds);
  }

  async reject(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    orderId: string,
    input: RejectOrderInput,
  ) {
    return this.closeOpenOrder(businessId, actorId, allowedBranchIds, orderId, "rejected", input.reason, ["pending"]);
  }

  async updateStatus(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    orderId: string,
    input: UpdateOrderStatusInput,
  ) {
    const order = await this.requireOrder(businessId, orderId);
    this.assertBranch(allowedBranchIds, order.branchId.toString());
    this.assertStatusTransition(order.status, input.status, order.fulfilmentType);
    order.status = input.status;
    this.pushHistory(order as never, actorId, input.status, input.reason ?? `Order marked ${input.status}`);
    await order.save();
    await recordOrderChange(order as never, "status");
    return this.toPublicOrder(order as never);
  }

  async fulfil(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    orderId: string,
    input: FulfilOrderInput,
  ) {
    const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    if (input.idempotencyKey) {
      const existing = await OrderFulfilmentModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
      if (existing) {
        if (existing.requestHash !== requestHash || existing.orderId.toString() !== orderId) {
          throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
        }
        return this.getStaff(businessId, orderId, allowedBranchIds);
      }
    }

    const order = await this.requireOrder(businessId, orderId);
    this.assertBranch(allowedBranchIds, order.branchId.toString());
    if (!fulfilableStatuses.has(order.status)) {
      throw new AppError(ErrorCode.CONFLICT, "This order cannot be fulfilled in its current status");
    }

    await withTransaction(async (session) => {
      const current = await CustomerOrderModel.findOne({ _id: orderId, businessId }).session(session);
      if (!current) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
      if (!fulfilableStatuses.has(current.status)) {
        throw new AppError(ErrorCode.CONFLICT, "This order cannot be fulfilled in its current status");
      }

      let postedMinor = 0;
      let cogsMinor = 0;
      let taxPostedMinor = 0;
      const fulfilmentLines = [];
      for (const requestLine of input.lines) {
        const line = current.lines.find((entry) => entry._id.toString() === requestLine.lineId);
        if (!line) throw new AppError(ErrorCode.NOT_FOUND, "Order line was not found");
        const remainingQty = this.remainingLineQuantity(line);
        if (compareQuantities(requestLine.quantity, remainingQty) > 0) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, "Cannot fulfil more than the remaining quantity");
        }
        const linePosted = this.postedForQuantity(line, requestLine.quantity, remainingQty);
        let lineCogs = 0;
        if (line.trackInventory && line.reservationId) {
          const baseQuantity = this.baseQuantityFor(line, requestLine.quantity, remainingQty);
          const posted = await this.inventory.consumeOrderReservation({
            businessId,
            reservationId: line.reservationId.toString(),
            quantity: baseQuantity,
            actorId,
            orderId,
            session,
          });
          lineCogs = posted.totalCostMinor;
          line.reservedQuantity = subtractQuantities(line.reservedQuantity.toString(), baseQuantity);
        }
        line.fulfilledQuantity = addQuantities(line.fulfilledQuantity.toString(), requestLine.quantity);
        line.postedMinor += linePosted;
        line.cogsMinor += lineCogs;
        postedMinor += linePosted;
        cogsMinor += lineCogs;
        taxPostedMinor +=
          line.lineTotalMinor === 0 ? 0 : Math.round((line.taxMinor * linePosted) / line.lineTotalMinor);
        fulfilmentLines.push({ lineId: line._id, quantity: requestLine.quantity, postedMinor: linePosted });
      }

      const feeToPost =
        current.fulfilmentType === "delivery" &&
        (current.deliveryFeeMinor ?? 0) > 0 &&
        (current.deliveryFeePostedMinor ?? 0) === 0
          ? (current.deliveryFeeMinor ?? 0)
          : 0;
      const chargeMinor = postedMinor + feeToPost;
      if (chargeMinor > 0) {
        await this.customers.postOrderCharge(
          businessId,
          current.customerId.toString(),
          chargeMinor,
          actorId,
          orderId,
          session,
        );
      }

      const postedBefore = current.postedMinor ?? 0;
      current.postedMinor += chargeMinor;
      current.deliveryFeePostedMinor = (current.deliveryFeePostedMinor ?? 0) + feeToPost;
      const paidMinor = current.paidMinor ?? 0;
      const prepaidAvailable = Math.max(0, paidMinor - postedBefore);
      const settleMinor = Math.min(prepaidAvailable, chargeMinor);
      if (settleMinor > 0) {
        await this.customers.postReceivablePayment(
          businessId,
          current.customerId.toString(),
          settleMinor,
          actorId,
          orderId,
          "other",
          session,
        );
        await this.accounting.post(
          businessId,
          actorId,
          {
            memo: `Prepaid settlement ${current.orderNumber}`,
            sourceType: "order_fulfilment",
            sourceId: orderId,
            eventKey: `prepaid-${current.postedMinor}`,
            lines: [
              { accountCode: AccountCode.WALLET, debitMinor: settleMinor },
              { accountCode: AccountCode.RECEIVABLE, creditMinor: settleMinor },
            ],
          },
          session,
        );
      }
      current.cogsMinor += cogsMinor;
      const fullyFulfilled = current.lines.every((line) => compareQuantities(this.remainingLineQuantity(line), "0") === 0);
      const nextStatus = fullyFulfilled ? "completed" : "partially_fulfilled";
      this.pushHistory(current as never, actorId, nextStatus, fullyFulfilled ? "Order fulfilled" : "Order partially fulfilled");
      current.status = nextStatus;
      await current.save({ session });
      const [fulfilment] = await OrderFulfilmentModel.create(
        [
          {
            businessId,
            orderId,
            actorId,
            lines: fulfilmentLines,
            postedMinor,
            cogsMinor,
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey, requestHash } : {}),
          },
        ],
        { session },
      );
      if (fulfilment && chargeMinor > 0) {
        const revenueMinor = chargeMinor - taxPostedMinor;
        await this.accounting.post(
          businessId,
          actorId,
          {
            memo: `Order fulfilment ${current.orderNumber}`,
            sourceType: "order_fulfilment",
            sourceId: fulfilment._id.toString(),
            eventKey: "create",
            lines: [
              { accountCode: AccountCode.RECEIVABLE, debitMinor: chargeMinor },
              { accountCode: AccountCode.REVENUE, creditMinor: revenueMinor },
              ...(taxPostedMinor > 0 ? [{ accountCode: AccountCode.TAX, creditMinor: taxPostedMinor }] : []),
              ...(cogsMinor > 0
                ? [
                    { accountCode: AccountCode.COGS, debitMinor: cogsMinor },
                    { accountCode: AccountCode.INVENTORY, creditMinor: cogsMinor },
                  ]
                : []),
            ],
          },
          session,
        );
      }
      await recordOrderChange(current as never, "status", session);
    });

    return this.getStaff(businessId, orderId, allowedBranchIds);
  }

  async cancel(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    orderId: string,
    input: CancelOrderInput,
  ) {
    return this.closeOpenOrder(businessId, actorId, allowedBranchIds, orderId, "cancelled", input.reason, [
      ...cancellableStatuses,
    ]);
  }

  async expirePendingOrders(businessId?: string) {
    const due = await CustomerOrderModel.find({
      ...(businessId ? { businessId } : {}),
      status: "pending",
      expiresAt: { $lte: new Date() },
    }).limit(50);
    let expired = 0;
    for (const order of due) {
      const active = await StockReservationModel.countDocuments({
        orderId: order._id,
        status: "active",
      });
      if (active > 0) continue;
      this.pushHistory(order as never, order.userId.toString(), "expired", "Reservation window ended");
      order.status = "expired";
      await order.save();
      await recordOrderChange(order as never, "status");
      expired += 1;
    }
    return { expired };
  }

  private async priceLines(
    businessId: string,
    branchId: string,
    lines: Array<{ variantId: string; quantity: string; unitId?: string | undefined }>,
    taxRateBps: number,
  ) {
    const priced = [];
    for (const line of lines) {
      const variant = await this.requireSellableVariant(businessId, line.variantId);
      const product = await ProductModel.findOne({ _id: variant.productId, businessId, active: true, customerVisible: true });
      if (!product) throw new AppError(ErrorCode.NOT_FOUND, "Product was not found");
      const unitId = line.unitId ?? product.saleUnitId?.toString() ?? product.baseUnitId.toString();
      const baseQuantity = await this.toBaseQuantity(businessId, product.baseUnitId.toString(), unitId, line.quantity);
      const override = await BranchPriceOverrideModel.findOne({ businessId, branchId, variantId: line.variantId });
      const unitPriceMinor = override?.priceMinor ?? variant.defaultPriceMinor;
      const grossMinor = totalCostMinor(line.quantity, unitPriceMinor);
      const taxMinor = taxMinorFromRate(grossMinor, taxRateBps);
      priced.push({
        variantId: line.variantId,
        productId: product._id.toString(),
        name: product.name,
        sku: variant.sku,
        unitId,
        quantity: line.quantity,
        baseQuantity,
        unitPriceMinor,
        discountMinor: 0,
        taxRateBps,
        grossMinor,
        taxMinor,
        lineTotalMinor: grossMinor + taxMinor,
        trackInventory: product.trackInventory,
      });
    }
    return priced;
  }

  private async toBaseQuantity(businessId: string, baseUnitId: string, unitId: string, quantity: string) {
    if (unitId === baseUnitId) return quantity;
    const conversion = await UnitConversionModel.findOne({
      businessId,
      $or: [
        { fromUnitId: unitId, toUnitId: baseUnitId },
        { fromUnitId: baseUnitId, toUnitId: unitId },
      ],
    });
    if (!conversion) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "A conversion between this unit and the base unit is required");
    }
    const factor = conversion.factor.toString();
    return conversion.fromUnitId.toString() === unitId
      ? multiplyQuantities(quantity, factor)
      : divideQuantities(quantity, factor);
  }

  private async requireSellableVariant(businessId: string, variantId: string) {
    const variant = await ProductVariantModel.findOne({ _id: variantId, businessId, active: true });
    if (!variant) throw new AppError(ErrorCode.NOT_FOUND, "Variant was not found");
    return variant;
  }

  private async closeOpenOrder(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    orderId: string,
    status: "rejected" | "cancelled",
    reason: string,
    allowedStatuses: string[],
  ) {
    const order = await this.requireOrder(businessId, orderId);
    this.assertBranch(allowedBranchIds, order.branchId.toString());
    if (!allowedStatuses.includes(order.status)) {
      throw new AppError(ErrorCode.CONFLICT, `This order cannot be ${status} in its current status`);
    }
    await withTransaction(async (session) => {
      const current = await CustomerOrderModel.findOne({ _id: orderId, businessId }).session(session);
      if (!current) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
      if (!allowedStatuses.includes(current.status)) {
        throw new AppError(ErrorCode.CONFLICT, `This order cannot be ${status} in its current status`);
      }
      for (const line of current.lines) {
        if (line.reservationId) {
          await this.inventory.releaseOrderReservation({
            businessId,
            reservationId: line.reservationId.toString(),
            actorId,
            orderId,
            session,
          });
        }
        const remaining = this.remainingLineQuantity(line);
        line.cancelledQuantity = addQuantities(line.cancelledQuantity?.toString() ?? "0", remaining);
        line.reservedQuantity = "0";
      }
      const nextStatus =
        status === "cancelled" && current.lines.some((line) => compareQuantities(line.fulfilledQuantity.toString(), "0") > 0)
          ? "completed"
          : status;
      this.pushHistory(current as never, actorId, nextStatus, reason);
      current.status = nextStatus;
      await current.save({ session });
      await recordOrderChange(current as never, "status", session);
    });
    return this.getStaff(businessId, orderId, allowedBranchIds);
  }

  deliveryFeeFor(
    fulfilmentType: string,
    goodsMinor: number,
    settings: { feeMinor: number; freeAboveMinor: number | null },
  ) {
    if (fulfilmentType !== "delivery") return 0;
    if (settings.freeAboveMinor !== null && goodsMinor >= settings.freeAboveMinor) return 0;
    return settings.feeMinor;
  }

  remainingOpenLines(order: {
    lines: Array<{
      _id: { toString(): string };
      quantity: { toString(): string };
      fulfilledQuantity: { toString(): string };
      cancelledQuantity?: { toString(): string } | null;
    }>;
  }) {
    return order.lines
      .map((line) => ({ lineId: line._id.toString(), quantity: this.remainingLineQuantity(line) }))
      .filter((line) => compareQuantities(line.quantity, "0") > 0);
  }

  private remainingLineQuantity(line: {
    quantity: { toString(): string };
    fulfilledQuantity: { toString(): string };
    cancelledQuantity?: { toString(): string } | null;
  }) {
    return subtractQuantities(
      subtractQuantities(line.quantity.toString(), line.fulfilledQuantity.toString()),
      line.cancelledQuantity?.toString() ?? "0",
    );
  }

  private postedForQuantity(
    line: {
      quantity: { toString(): string };
      lineTotalMinor: number;
      postedMinor?: number | null;
    },
    quantity: string,
    remainingQty: string,
  ) {
    if (compareQuantities(quantity, remainingQty) === 0) {
      return line.lineTotalMinor - (line.postedMinor ?? 0);
    }
    return proportionalMinor(line.lineTotalMinor, quantity, line.quantity.toString());
  }

  private baseQuantityFor(
    line: {
      quantity: { toString(): string };
      baseQuantity: { toString(): string };
      reservedQuantity: { toString(): string };
    },
    quantity: string,
    remainingQty: string,
  ) {
    if (compareQuantities(quantity, remainingQty) === 0) {
      return line.reservedQuantity.toString();
    }
    return multiplyQuantities(quantity, divideQuantities(line.baseQuantity.toString(), line.quantity.toString()));
  }

  private assertStatusTransition(current: string, next: string, fulfilmentType: string) {
    const allowed: Record<string, string[]> = {
      confirmed: ["processing"],
      processing: fulfilmentType === "delivery" ? ["out_for_delivery"] : ["ready"],
      partially_fulfilled: fulfilmentType === "delivery" ? ["out_for_delivery"] : ["ready"],
    };
    if (!allowed[current]?.includes(next)) {
      throw new AppError(ErrorCode.CONFLICT, "That status change is not allowed");
    }
  }

  private pushHistory(
    order: {
      status: string;
      statusHistory: Array<{ from: string; to: string; actorId: unknown; reason?: string; createdAt: Date }>;
    },
    actorId: string,
    to: string,
    reason: string,
  ) {
    order.statusHistory.push({ from: order.status, to, actorId, reason, createdAt: new Date() });
  }

  private async requireOrder(businessId: string, orderId: string) {
    const order = await CustomerOrderModel.findOne({ _id: orderId, businessId });
    if (!order) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
    return order;
  }

  private assertBranch(allowedBranchIds: BranchScope, branchId: string) {
    if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(branchId)) {
      throw new AppError(ErrorCode.BRANCH_FORBIDDEN, "You do not have access to this branch");
    }
  }

  private async requirePublicBusiness(businessId: string) {
    const business = await BusinessModel.findOne({ _id: businessId, status: { $nin: ["suspended", "cancelled"] } });
    if (!business) throw new AppError(ErrorCode.NOT_FOUND, "Shop was not found");
    return business;
  }

  private async nextOrderNumber(businessId: string, session: ClientSession) {
    const counter = await CounterModel.findOneAndUpdate(
      { businessId, name: "customer_order" },
      { $inc: { value: 1 } },
      { returnDocument: "after", upsert: true, session },
    );
    return `ORD-${String(counter?.value ?? 1).padStart(6, "0")}`;
  }

  private toPublicCart(
    cart: {
      businessId?: { toString(): string };
      branchId?: { toString(): string } | null;
      lines?: Array<{ variantId: { toString(): string }; quantity: string; unitId?: { toString(): string } | null }>;
    } | null,
    businessId: string,
  ) {
    return {
      businessId,
      branchId: cart?.branchId?.toString() ?? null,
      lines: (cart?.lines ?? []).map((line) => ({
        variantId: line.variantId.toString(),
        quantity: line.quantity,
        unitId: line.unitId?.toString() ?? null,
      })),
    };
  }

  private toPublicOrder(order: {
    _id: { toString(): string };
    businessId: { toString(): string };
    branchId: { toString(): string };
    customerId: { toString(): string };
    orderNumber: string;
    status: string;
    paymentStatus: string;
    fulfilmentType: string;
    paymentIntent: string;
    deliveryAddress?: string | null;
    deliveryContactName?: string | null;
    deliveryContactPhone?: string | null;
    deliveryFeeMinor?: number | null;
    deliveryFeePostedMinor?: number | null;
    note?: string | null;
    lines: Array<{
      _id: { toString(): string };
      variantId: { toString(): string };
      name: string;
      sku: string;
      quantity: { toString(): string };
      reservedQuantity: { toString(): string };
      fulfilledQuantity: { toString(): string };
      cancelledQuantity?: { toString(): string } | null;
      unitPriceMinor: number;
      taxMinor: number;
      lineTotalMinor: number;
      postedMinor?: number | null;
      cogsMinor?: number | null;
    }>;
    subtotalMinor: number;
    taxMinor: number;
    totalMinor: number;
    postedMinor?: number | null;
    paidMinor?: number | null;
    refundedMinor?: number | null;
    cogsMinor?: number | null;
    statusHistory?: Array<{
      from: string;
      to: string;
      actorId: { toString(): string };
      reason?: string | null;
      createdAt: Date;
    }>;
    expiresAt?: Date | null;
    createdAt?: Date;
  }) {
    return {
      id: order._id.toString(),
      businessId: order.businessId.toString(),
      branchId: order.branchId.toString(),
      customerId: order.customerId.toString(),
      orderNumber: order.orderNumber,
      status: order.status,
      paymentStatus: order.paymentStatus,
      fulfilmentType: order.fulfilmentType,
      paymentIntent: order.paymentIntent,
      deliveryAddress: order.deliveryAddress ?? null,
      deliveryContactName: order.deliveryContactName ?? null,
      deliveryContactPhone: order.deliveryContactPhone ?? null,
      deliveryFeeMinor: order.deliveryFeeMinor ?? 0,
      deliveryFeePostedMinor: order.deliveryFeePostedMinor ?? 0,
      note: order.note ?? null,
      lines: order.lines.map((line) => ({
        id: line._id.toString(),
        variantId: line.variantId.toString(),
        name: line.name,
        sku: line.sku,
        quantity: line.quantity.toString(),
        reservedQuantity: line.reservedQuantity.toString(),
        fulfilledQuantity: line.fulfilledQuantity.toString(),
        cancelledQuantity: line.cancelledQuantity?.toString() ?? "0",
        unitPriceMinor: line.unitPriceMinor,
        taxMinor: line.taxMinor,
        lineTotalMinor: line.lineTotalMinor,
        postedMinor: line.postedMinor ?? 0,
        cogsMinor: line.cogsMinor ?? 0,
      })),
      subtotalMinor: order.subtotalMinor,
      taxMinor: order.taxMinor,
      totalMinor: order.totalMinor,
      postedMinor: order.postedMinor ?? 0,
      paidMinor: order.paidMinor ?? 0,
      refundedMinor: order.refundedMinor ?? 0,
      cogsMinor: order.cogsMinor ?? 0,
      statusHistory: (order.statusHistory ?? []).map((entry) => ({
        from: entry.from,
        to: entry.to,
        actorId: entry.actorId.toString(),
        reason: entry.reason ?? null,
        createdAt: entry.createdAt,
      })),
      expiresAt: order.expiresAt ?? null,
      createdAt: order.createdAt ?? null,
    };
  }
}

export async function loadAuthUser(userId: string) {
  const user = await UserModel.findById(userId);
  if (!user) throw new AppError(ErrorCode.UNAUTHENTICATED, "Authentication is required");
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email ?? null,
    phone: user.phone ?? null,
  };
}

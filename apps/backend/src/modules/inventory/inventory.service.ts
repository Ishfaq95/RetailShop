import mongoose from "mongoose";
import {
  ErrorCode,
  type AdjustStockInput,
  type ConsumeReservationInput,
  type CreateReservationInput,
  type StockCountInput,
  type StockTransferInput,
} from "@retail/shared";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import { AuditLogModel } from "../audit/audit.model.js";
import { BranchModel } from "../business/branch.model.js";
import { BusinessModel } from "../business/business.model.js";
import { ProductModel, ProductVariantModel, UnitModel } from "../catalog/catalog.models.js";
import { AccountCode, type AccountingService } from "../accounting/accounting.service.js";
import {
  StockBalanceModel,
  StockCountModel,
  StockMovementModel,
  StockReservationModel,
  StockTransferModel,
} from "./inventory.models.js";
import {
  addQuantities,
  compareQuantities,
  isNegativeQuantity,
  isZeroQuantity,
  subtractQuantities,
  totalCostMinor,
  weightedAverageCost,
} from "./quantity.js";
import { recordStockChange } from "../notifications/domainEvents.js";

type BranchScope = string[];

type MovementType =
  | "opening"
  | "purchase_receipt"
  | "sale_fulfilment"
  | "customer_return"
  | "supplier_return"
  | "damage"
  | "loss"
  | "adjustment"
  | "transfer_out"
  | "transfer_in"
  | "reservation_hold"
  | "reservation_release"
  | "reversal";

type StockChange = {
  businessId: string;
  branchId: string;
  variantId: string;
  onHandDelta: string;
  reservedDelta: string;
  type: MovementType;
  actorId: string;
  sourceType: string;
  sourceId: string;
  reason?: string;
  incomingCostMinor?: number;
  session: mongoose.ClientSession;
};

export class InventoryService {
  constructor(private readonly accounting?: AccountingService) {}

  async listBalances(businessId: string, allowedBranchIds: BranchScope, branchId?: string) {
    this.assertBranchFilter(allowedBranchIds, branchId);
    const balances = await StockBalanceModel.find({
      businessId,
      ...this.branchQuery(allowedBranchIds, branchId),
    }).sort({ updatedAt: -1 });
    const variants = await ProductVariantModel.find({
      businessId,
      _id: { $in: balances.map((balance) => balance.variantId) },
    });
    const thresholdByVariant = new Map(
      variants.map((variant) => [variant._id.toString(), variant.lowStockThreshold?.toString() ?? null]),
    );

    return balances.map((balance) => {
      const available = balance.available.toString();
      const threshold = thresholdByVariant.get(balance.variantId.toString()) ?? null;
      return {
        id: balance._id.toString(),
        branchId: balance.branchId.toString(),
        variantId: balance.variantId.toString(),
        onHand: balance.onHand.toString(),
        reserved: balance.reserved.toString(),
        available,
        avgCostMinor: balance.avgCostMinor,
        lowStock: Boolean(threshold && compareQuantities(available, "0") > 0 && compareQuantities(available, threshold) <= 0),
      };
    });
  }

  async listMovements(businessId: string, allowedBranchIds: BranchScope, branchId?: string, variantId?: string) {
    this.assertBranchFilter(allowedBranchIds, branchId);
    const movements = await StockMovementModel.find({
      businessId,
      ...this.branchQuery(allowedBranchIds, branchId),
      ...(variantId ? { variantId } : {}),
    })
      .sort({ createdAt: -1 })
      .limit(100);

    return movements.map((movement) => ({
      id: movement._id.toString(),
      branchId: movement.branchId.toString(),
      variantId: movement.variantId.toString(),
      type: movement.type,
      quantity: movement.quantity.toString(),
      onHandBefore: movement.onHandBefore.toString(),
      onHandAfter: movement.onHandAfter.toString(),
      reservedBefore: movement.reservedBefore.toString(),
      reservedAfter: movement.reservedAfter.toString(),
      unitCostMinor: movement.unitCostMinor ?? null,
      totalCostMinor: movement.totalCostMinor ?? null,
      reason: movement.reason ?? null,
      sourceType: movement.sourceType,
      sourceId: movement.sourceId,
      createdAt: movement.createdAt,
    }));
  }

  async adjust(
    businessId: string,
    actorId: string,
    input: AdjustStockInput,
    allowedBranchIds: BranchScope,
    requestId: string,
  ) {
    this.assertBranch(allowedBranchIds, input.branchId);
    await this.requireBranch(businessId, input.branchId);
    const precision = await this.requireTrackedVariant(businessId, input.variantId);
    this.assertPrecision(input.quantity, precision);

    const movementType: MovementType =
      input.type === "opening"
        ? "opening"
        : input.type === "damage"
          ? "damage"
          : input.type === "loss"
            ? "loss"
            : "adjustment";
    const signed = input.direction === "increase" ? input.quantity : `-${input.quantity}`;

    const result = await withTransaction(async (session) => {
      const posted = await this.applyChange({
        businessId,
        branchId: input.branchId,
        variantId: input.variantId,
        onHandDelta: signed,
        reservedDelta: "0",
        type: movementType,
        actorId,
        sourceType: "adjustment",
        sourceId: "pending",
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.direction === "increase" && input.unitCostMinor !== undefined
          ? { incomingCostMinor: input.unitCostMinor }
          : {}),
        session,
      });
      if (this.accounting && posted.totalCostMinor > 0) {
        const increase = input.direction === "increase";
        await this.accounting.post(
          businessId,
          actorId,
          {
            memo: `Stock ${input.type}`,
            sourceType: "stock_adjustment",
            sourceId: posted.movementId,
            eventKey: "create",
            lines: increase
              ? [
                  { accountCode: AccountCode.INVENTORY, debitMinor: posted.totalCostMinor },
                  { accountCode: input.type === "opening" ? AccountCode.EQUITY : AccountCode.INVENTORY_LOSS, creditMinor: posted.totalCostMinor },
                ]
              : [
                  { accountCode: AccountCode.INVENTORY_LOSS, debitMinor: posted.totalCostMinor },
                  { accountCode: AccountCode.INVENTORY, creditMinor: posted.totalCostMinor },
                ],
          },
          session,
        );
      }
      return posted;
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "inventory.adjust",
      entityType: "stockMovement",
      entityId: result.movementId,
      summary: `${input.direction} ${input.quantity}`,
      requestId,
    });
    return result.balance;
  }

  async postCount(
    businessId: string,
    actorId: string,
    input: StockCountInput,
    allowedBranchIds: BranchScope,
    requestId: string,
  ) {
    this.assertBranch(allowedBranchIds, input.branchId);
    await this.requireBranch(businessId, input.branchId);
    const seen = new Set<string>();
    for (const line of input.lines) {
      if (seen.has(line.variantId)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "A count cannot repeat the same variant");
      }
      seen.add(line.variantId);
      const precision = await this.requireTrackedVariant(businessId, line.variantId);
      this.assertPrecision(line.countedQuantity, precision);
    }

    const count = await withTransaction(async (session) => {
      const [header] = await StockCountModel.create(
        [
          {
            businessId,
            branchId: input.branchId,
            countedBy: actorId,
            status: "posted",
            lines: [],
          },
        ],
        { session },
      );
      if (!header) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create stock count");
      }

      const lines = [];
      for (const line of input.lines) {
        const balance = await this.loadBalance(businessId, input.branchId, line.variantId, session);
        const systemQuantity = balance.onHand.toString();
        const variance = subtractQuantities(line.countedQuantity, systemQuantity);
        if (compareQuantities(line.countedQuantity, balance.reserved.toString()) < 0) {
          throw new AppError(ErrorCode.INSUFFICIENT_STOCK, "Counted quantity cannot be below reserved stock");
        }
        if (!isZeroQuantity(variance)) {
          await this.applyChange({
            businessId,
            branchId: input.branchId,
            variantId: line.variantId,
            onHandDelta: variance,
            reservedDelta: "0",
            type: "adjustment",
            actorId,
            sourceType: "stock_count",
            sourceId: header._id.toString(),
            reason: "Stock count variance",
            session,
          });
        }
        lines.push({
          variantId: line.variantId,
          systemQuantity: systemQuantity,
          countedQuantity: line.countedQuantity,
          variance: variance,
        });
      }
      header.set("lines", lines);
      await header.save({ session });
      return header;
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "inventory.count",
      entityType: "stockCount",
      entityId: count._id.toString(),
      summary: `Posted stock count with ${input.lines.length} lines`,
      requestId,
    });

    return {
      id: count._id.toString(),
      branchId: input.branchId,
      status: "posted",
      lines: count.lines.map((line) => ({
        variantId: line.variantId.toString(),
        systemQuantity: line.systemQuantity.toString(),
        countedQuantity: line.countedQuantity.toString(),
        variance: line.variance.toString(),
      })),
    };
  }

  async transfer(
    businessId: string,
    actorId: string,
    input: StockTransferInput,
    allowedBranchIds: BranchScope,
    requestId: string,
  ) {
    this.assertBranch(allowedBranchIds, input.fromBranchId);
    this.assertBranch(allowedBranchIds, input.toBranchId);
    await this.requireBranch(businessId, input.fromBranchId);
    await this.requireBranch(businessId, input.toBranchId);
    const seen = new Set<string>();
    for (const line of input.lines) {
      if (seen.has(line.variantId)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "A transfer cannot repeat the same variant");
      }
      seen.add(line.variantId);
      const precision = await this.requireTrackedVariant(businessId, line.variantId);
      this.assertPrecision(line.quantity, precision);
    }

    const transfer = await withTransaction(async (session) => {
      const postedLines = [];
      const [header] = await StockTransferModel.create(
        [
          {
            businessId,
            fromBranchId: input.fromBranchId,
            toBranchId: input.toBranchId,
            status: "completed",
            lines: [],
          },
        ],
        { session },
      );
      if (!header) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create transfer");
      }

      for (const line of input.lines) {
        const source = await this.loadBalance(businessId, input.fromBranchId, line.variantId, session);
        const unitCostMinor = source.avgCostMinor;
        await this.applyChange({
          businessId,
          branchId: input.fromBranchId,
          variantId: line.variantId,
          onHandDelta: `-${line.quantity}`,
          reservedDelta: "0",
          type: "transfer_out",
          actorId,
          sourceType: "stock_transfer",
          sourceId: header._id.toString(),
          reason: "Branch transfer out",
          session,
        });
        await this.applyChange({
          businessId,
          branchId: input.toBranchId,
          variantId: line.variantId,
          onHandDelta: line.quantity,
          reservedDelta: "0",
          type: "transfer_in",
          actorId,
          sourceType: "stock_transfer",
          sourceId: header._id.toString(),
          reason: "Branch transfer in",
          incomingCostMinor: unitCostMinor,
          session,
        });
        postedLines.push({
          variantId: line.variantId,
          quantity: line.quantity,
          unitCostMinor,
        });
      }
      header.set("lines", postedLines);
      await header.save({ session });
      return header;
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "inventory.transfer",
      entityType: "stockTransfer",
      entityId: transfer._id.toString(),
      summary: `Transferred stock from ${input.fromBranchId} to ${input.toBranchId}`,
      requestId,
    });

    return {
      id: transfer._id.toString(),
      fromBranchId: input.fromBranchId,
      toBranchId: input.toBranchId,
      status: "completed",
      lines: transfer.lines.map((line) => ({
        variantId: line.variantId.toString(),
        quantity: line.quantity.toString(),
        unitCostMinor: line.unitCostMinor,
      })),
    };
  }

  async listReservations(businessId: string, allowedBranchIds: BranchScope, branchId?: string) {
    this.assertBranchFilter(allowedBranchIds, branchId);
    const reservations = await StockReservationModel.find({
      businessId,
      ...this.branchQuery(allowedBranchIds, branchId),
    }).sort({ createdAt: -1 });
    return reservations.map((reservation) => this.toPublicReservation(reservation));
  }

  async reserve(
    businessId: string,
    actorId: string,
    input: CreateReservationInput,
    allowedBranchIds: BranchScope,
  ) {
    this.assertBranch(allowedBranchIds, input.branchId);
    await this.requireBranch(businessId, input.branchId);
    const precision = await this.requireTrackedVariant(businessId, input.variantId);
    this.assertPrecision(input.quantity, precision);

    if (input.idempotencyKey) {
      const existing = await StockReservationModel.findOne({
        businessId,
        idempotencyKey: input.idempotencyKey,
      });
      if (existing) {
        if (
          existing.branchId.toString() !== input.branchId ||
          existing.variantId.toString() !== input.variantId ||
          existing.quantity.toString() !== input.quantity
        ) {
          throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
        }
        return this.toPublicReservation(existing);
      }
    }

    const business = await BusinessModel.findById(businessId);
    const reservationMinutes = business?.settings?.reservationMinutes ?? 30;
    const expiresAt = new Date(Date.now() + reservationMinutes * 60_000);

    try {
      const reservation = await withTransaction(async (session) => {
        const [created] = await StockReservationModel.create(
          [
            {
              businessId,
              branchId: input.branchId,
              variantId: input.variantId,
              quantity: input.quantity,
              consumedQuantity: "0",
              releasedQuantity: "0",
              status: "active",
              autoExpire: true,
              expiresAt,
              sourceType: "manual",
              createdBy: actorId,
              ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
            },
          ],
          { session },
        );
        if (!created) {
          throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create reservation");
        }
        await this.applyChange({
          businessId,
          branchId: input.branchId,
          variantId: input.variantId,
          onHandDelta: "0",
          reservedDelta: input.quantity,
          type: "reservation_hold",
          actorId,
          sourceType: "reservation",
          sourceId: created._id.toString(),
          reason: "Stock reserved",
          session,
        });
        return created;
      });
      return this.toPublicReservation(reservation);
    } catch (error) {
      if (input.idempotencyKey && this.isDuplicate(error)) {
        const existing = await StockReservationModel.findOne({
          businessId,
          idempotencyKey: input.idempotencyKey,
        });
        if (existing) return this.toPublicReservation(existing);
      }
      throw error;
    }
  }

  async reserveForOrder(input: {
    businessId: string;
    branchId: string;
    variantId: string;
    quantity: string;
    actorId: string;
    orderId: string;
    expiresAt: Date;
    session: mongoose.ClientSession;
  }) {
    const precision = await this.requireTrackedVariant(input.businessId, input.variantId);
    this.assertPrecision(input.quantity, precision);
    const [created] = await StockReservationModel.create(
      [
        {
          businessId: input.businessId,
          branchId: input.branchId,
          variantId: input.variantId,
          quantity: input.quantity,
          consumedQuantity: "0",
          releasedQuantity: "0",
          status: "active",
          autoExpire: true,
          expiresAt: input.expiresAt,
          sourceType: "order",
          orderId: input.orderId,
          createdBy: input.actorId,
        },
      ],
      { session: input.session },
    );
    if (!created) {
      throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create reservation");
    }
    await this.applyChange({
      businessId: input.businessId,
      branchId: input.branchId,
      variantId: input.variantId,
      onHandDelta: "0",
      reservedDelta: input.quantity,
      type: "reservation_hold",
      actorId: input.actorId,
      sourceType: "order",
      sourceId: input.orderId,
      reason: "Order reserved",
      session: input.session,
    });
    return created._id.toString();
  }

  async releaseReservation(businessId: string, actorId: string, reservationId: string, allowedBranchIds: BranchScope) {
    return this.closeReservation(businessId, actorId, reservationId, allowedBranchIds, "released");
  }

  async disableOrderReservationExpiry(orderId: string, session: mongoose.ClientSession) {
    await StockReservationModel.updateMany(
      { orderId, status: "active" },
      { $set: { autoExpire: false } },
      { session },
    );
  }

  async consumeOrderReservation(input: {
    businessId: string;
    reservationId: string;
    quantity: string;
    actorId: string;
    orderId: string;
    session: mongoose.ClientSession;
  }) {
    const current = await StockReservationModel.findOne({
      _id: input.reservationId,
      businessId: input.businessId,
      status: "active",
    }).session(input.session);
    if (!current) {
      throw new AppError(ErrorCode.CONFLICT, "Reservation is no longer active");
    }
    const remaining = this.remainingQuantity(current);
    if (compareQuantities(input.quantity, remaining) > 0) {
      throw new AppError(ErrorCode.INSUFFICIENT_STOCK, "Cannot consume more than the reserved quantity");
    }
    const posted = await this.applyChange({
      businessId: input.businessId,
      branchId: current.branchId.toString(),
      variantId: current.variantId.toString(),
      onHandDelta: `-${input.quantity}`,
      reservedDelta: `-${input.quantity}`,
      type: "sale_fulfilment",
      actorId: input.actorId,
      sourceType: "order",
      sourceId: input.orderId,
      reason: "Order fulfilment",
      session: input.session,
    });
    current.consumedQuantity = addQuantities(current.consumedQuantity.toString(), input.quantity);
    if (isZeroQuantity(this.remainingQuantity(current))) {
      current.status = "consumed";
    }
    await current.save({ session: input.session });
    return posted;
  }

  async releaseOrderReservation(input: {
    businessId: string;
    reservationId: string;
    actorId: string;
    orderId: string;
    session: mongoose.ClientSession;
  }) {
    const current = await StockReservationModel.findOne({
      _id: input.reservationId,
      businessId: input.businessId,
      status: "active",
    }).session(input.session);
    if (!current) return;
    const remaining = this.remainingQuantity(current);
    if (!isZeroQuantity(remaining)) {
      await this.applyChange({
        businessId: input.businessId,
        branchId: current.branchId.toString(),
        variantId: current.variantId.toString(),
        onHandDelta: "0",
        reservedDelta: `-${remaining}`,
        type: "reservation_release",
        actorId: input.actorId,
        sourceType: "order",
        sourceId: input.orderId,
        reason: "Order reservation released",
        session: input.session,
      });
    }
    current.releasedQuantity = addQuantities(current.releasedQuantity.toString(), remaining);
    current.status = "released";
    await current.save({ session: input.session });
  }

  async consumeReservation(
    businessId: string,
    actorId: string,
    reservationId: string,
    input: ConsumeReservationInput,
    allowedBranchIds: BranchScope,
  ) {
    const reservation = await StockReservationModel.findOne({ _id: reservationId, businessId });
    if (!reservation) {
      throw new AppError(ErrorCode.NOT_FOUND, "Reservation was not found");
    }
    this.assertBranch(allowedBranchIds, reservation.branchId.toString());
    if (reservation.status !== "active") {
      throw new AppError(ErrorCode.CONFLICT, "Reservation is no longer active");
    }
    const remaining = this.remainingQuantity(reservation);
    const quantity = input.quantity ?? remaining;
    const precision = await this.requireTrackedVariant(businessId, reservation.variantId.toString());
    this.assertPrecision(quantity, precision);
    if (compareQuantities(quantity, remaining) > 0) {
      throw new AppError(ErrorCode.INSUFFICIENT_STOCK, "Cannot consume more than the reserved quantity");
    }

    const updated = await withTransaction(async (session) => {
      const current = await StockReservationModel.findOne({ _id: reservationId, businessId, status: "active" }).session(
        session,
      );
      if (!current) {
        throw new AppError(ErrorCode.CONFLICT, "Reservation is no longer active");
      }
      await this.applyChange({
        businessId,
        branchId: current.branchId.toString(),
        variantId: current.variantId.toString(),
        onHandDelta: `-${quantity}`,
        reservedDelta: `-${quantity}`,
        type: "sale_fulfilment",
        actorId,
        sourceType: "reservation",
        sourceId: current._id.toString(),
        reason: "Reservation consumed",
        session,
      });
      current.consumedQuantity = addQuantities(current.consumedQuantity.toString(), quantity);
      if (isZeroQuantity(this.remainingQuantity(current))) {
        current.status = "consumed";
      }
      await current.save({ session });
      return current;
    });
    return this.toPublicReservation(updated);
  }

  async expireDueReservations(businessId?: string) {
    const due = await StockReservationModel.find({
      ...(businessId ? { businessId } : {}),
      status: "active",
      autoExpire: true,
      expiresAt: { $lte: new Date() },
    }).limit(50);
    let expired = 0;
    for (const reservation of due) {
      try {
        await this.closeReservation(
          reservation.businessId.toString(),
          reservation.createdBy.toString(),
          reservation._id.toString(),
          [],
          "expired",
          true,
        );
        expired += 1;
      } catch {
        // Another worker or release may have closed it first.
      }
    }
    return { expired };
  }

  async receiveStock(input: {
    businessId: string;
    branchId: string;
    variantId: string;
    baseQuantity: string;
    unitCostMinor: number;
    actorId: string;
    sourceId: string;
    session: mongoose.ClientSession;
  }) {
    await this.requireTrackedVariant(input.businessId, input.variantId);
    return this.applyChange({
      businessId: input.businessId,
      branchId: input.branchId,
      variantId: input.variantId,
      onHandDelta: input.baseQuantity,
      reservedDelta: "0",
      type: "purchase_receipt",
      actorId: input.actorId,
      sourceType: "goods_receipt",
      sourceId: input.sourceId,
      reason: "Goods receipt",
      incomingCostMinor: input.unitCostMinor,
      session: input.session,
    });
  }

  async fulfilSale(input: {
    businessId: string;
    branchId: string;
    variantId: string;
    baseQuantity: string;
    actorId: string;
    sourceId: string;
    session: mongoose.ClientSession;
  }) {
    await this.requireTrackedVariant(input.businessId, input.variantId);
    return this.applyChange({
      businessId: input.businessId,
      branchId: input.branchId,
      variantId: input.variantId,
      onHandDelta: `-${input.baseQuantity}`,
      reservedDelta: "0",
      type: "sale_fulfilment",
      actorId: input.actorId,
      sourceType: "sale",
      sourceId: input.sourceId,
      reason: "POS sale",
      session: input.session,
    });
  }

  async restockCustomerReturn(input: {
    businessId: string;
    branchId: string;
    variantId: string;
    baseQuantity: string;
    unitCostMinor: number;
    actorId: string;
    sourceId: string;
    reason: string;
    session: mongoose.ClientSession;
  }) {
    await this.requireTrackedVariant(input.businessId, input.variantId);
    return this.applyChange({
      businessId: input.businessId,
      branchId: input.branchId,
      variantId: input.variantId,
      onHandDelta: input.baseQuantity,
      reservedDelta: "0",
      type: "customer_return",
      actorId: input.actorId,
      sourceType: "sale_return",
      sourceId: input.sourceId,
      reason: input.reason,
      incomingCostMinor: input.unitCostMinor,
      session: input.session,
    });
  }

  async recordDamagedCustomerReturn(input: {
    businessId: string;
    branchId: string;
    variantId: string;
    baseQuantity: string;
    unitCostMinor: number;
    actorId: string;
    sourceId: string;
    reason: string;
    session: mongoose.ClientSession;
  }) {
    await this.requireTrackedVariant(input.businessId, input.variantId);
    const balance = await this.loadBalance(input.businessId, input.branchId, input.variantId, input.session);
    const onHand = balance.onHand.toString();
    const reserved = balance.reserved.toString();
    const [movement] = await StockMovementModel.create(
      [
        {
          businessId: input.businessId,
          branchId: input.branchId,
          variantId: input.variantId,
          type: "damage",
          quantity: input.baseQuantity,
          onHandBefore: onHand,
          onHandAfter: onHand,
          reservedBefore: reserved,
          reservedAfter: reserved,
          unitCostMinor: input.unitCostMinor,
          totalCostMinor: totalCostMinor(input.baseQuantity, input.unitCostMinor),
          sourceType: "sale_return",
          sourceId: input.sourceId,
          actorId: input.actorId,
          reason: input.reason,
        },
      ],
      { session: input.session },
    );
    if (!movement) {
      throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to write stock movement");
    }
    return { movementId: movement._id.toString() };
  }

  async returnToSupplier(input: {
    businessId: string;
    branchId: string;
    variantId: string;
    baseQuantity: string;
    actorId: string;
    sourceId: string;
    reason: string;
    session: mongoose.ClientSession;
  }) {
    await this.requireTrackedVariant(input.businessId, input.variantId);
    return this.applyChange({
      businessId: input.businessId,
      branchId: input.branchId,
      variantId: input.variantId,
      onHandDelta: `-${input.baseQuantity}`,
      reservedDelta: "0",
      type: "supplier_return",
      actorId: input.actorId,
      sourceType: "supplier_return",
      sourceId: input.sourceId,
      reason: input.reason,
      session: input.session,
    });
  }

  async attachPublicStock(
    businessId: string,
    products: Array<{
      variants: Array<{ id: string; lowStockThreshold: string | null } & Record<string, unknown>>;
    }>,
  ) {
    const business = await BusinessModel.findById(businessId);
    const visibility = business?.settings?.stockVisibility ?? "availability";
    const variantIds = products.flatMap((product) => product.variants.map((variant) => variant.id));
    const balances = await StockBalanceModel.find({ businessId, variantId: { $in: variantIds } });
    const availableByVariant = new Map<string, string>();
    for (const balance of balances) {
      const variantId = balance.variantId.toString();
      availableByVariant.set(
        variantId,
        addQuantities(availableByVariant.get(variantId) ?? "0", balance.available.toString()),
      );
    }

    return products.map((product) => ({
      ...product,
      variants: product.variants.map((variant) => {
        const available = availableByVariant.get(variant.id) ?? "0";
        return {
          ...variant,
          stock: this.toPublicStock(available, variant.lowStockThreshold, visibility),
        };
      }),
    }));
  }

  private async closeReservation(
    businessId: string,
    actorId: string,
    reservationId: string,
    allowedBranchIds: BranchScope,
    status: "released" | "expired",
    system = false,
  ) {
    const reservation = await StockReservationModel.findOne({ _id: reservationId, businessId });
    if (!reservation) {
      throw new AppError(ErrorCode.NOT_FOUND, "Reservation was not found");
    }
    if (!system) {
      this.assertBranch(allowedBranchIds, reservation.branchId.toString());
    }
    if (reservation.status !== "active") {
      throw new AppError(ErrorCode.CONFLICT, "Reservation is no longer active");
    }

    const updated = await withTransaction(async (session) => {
      const current = await StockReservationModel.findOne({ _id: reservationId, businessId, status: "active" }).session(
        session,
      );
      if (!current) {
        throw new AppError(ErrorCode.CONFLICT, "Reservation is no longer active");
      }
      const remaining = this.remainingQuantity(current);
      if (!isZeroQuantity(remaining)) {
        await this.applyChange({
          businessId,
          branchId: current.branchId.toString(),
          variantId: current.variantId.toString(),
          onHandDelta: "0",
          reservedDelta: `-${remaining}`,
          type: "reservation_release",
          actorId: system ? current.createdBy.toString() : actorId,
          sourceType: "reservation",
          sourceId: current._id.toString(),
          reason: status === "expired" ? "Reservation expired" : "Reservation released",
          session,
        });
      }
      current.releasedQuantity = addQuantities(current.releasedQuantity.toString(), remaining);
      current.status = status;
      await current.save({ session });
      return current;
    });
    return this.toPublicReservation(updated);
  }

  private async applyChange(change: StockChange) {
    const balance = await this.loadBalance(change.businessId, change.branchId, change.variantId, change.session);
    const onHandBefore = balance.onHand.toString();
    const reservedBefore = balance.reserved.toString();
    const onHandAfter = addQuantities(onHandBefore, change.onHandDelta);
    const reservedAfter = addQuantities(reservedBefore, change.reservedDelta);
    const availableAfter = subtractQuantities(onHandAfter, reservedAfter);

    if (isNegativeQuantity(onHandAfter) || isNegativeQuantity(reservedAfter) || isNegativeQuantity(availableAfter)) {
      throw new AppError(ErrorCode.INSUFFICIENT_STOCK, "Not enough available stock");
    }

    let avgCostMinor = balance.avgCostMinor;
    let unitCostMinor = balance.avgCostMinor;
    if (compareQuantities(change.onHandDelta, "0") > 0) {
      unitCostMinor = change.incomingCostMinor ?? balance.avgCostMinor;
      avgCostMinor = weightedAverageCost(onHandBefore, balance.avgCostMinor, change.onHandDelta, unitCostMinor);
    }

    const updated = await StockBalanceModel.updateOne(
      { _id: balance._id, version: balance.version },
      {
        $set: {
          onHand: onHandAfter,
          reserved: reservedAfter,
          available: availableAfter,
          avgCostMinor,
          version: balance.version + 1,
        },
      },
      { session: change.session },
    );
    if (updated.modifiedCount !== 1) {
      throw new AppError(ErrorCode.CONFLICT, "Stock changed, try again");
    }

    const quantity = change.onHandDelta === "0" ? change.reservedDelta.replace("-", "") : change.onHandDelta.replace("-", "");
    const movementId = new mongoose.Types.ObjectId();
    const sourceId = change.sourceId === "pending" ? movementId.toString() : change.sourceId;
    const [movement] = await StockMovementModel.create(
      [
        {
          _id: movementId,
          businessId: change.businessId,
          branchId: change.branchId,
          variantId: change.variantId,
          type: change.type,
          quantity: quantity.startsWith("-") ? quantity.slice(1) : quantity,
          onHandBefore,
          onHandAfter,
          reservedBefore,
          reservedAfter,
          unitCostMinor,
          totalCostMinor: totalCostMinor(quantity.replace("-", ""), unitCostMinor),
          sourceType: change.sourceType,
          sourceId,
          actorId: change.actorId,
          ...(change.reason ? { reason: change.reason } : {}),
        },
      ],
      { session: change.session },
    );
    if (!movement) {
      throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to write stock movement");
    }

    await recordStockChange(change.businessId, change.branchId, change.variantId, change.session);

    return {
      movementId: movement._id.toString(),
      unitCostMinor,
      totalCostMinor: totalCostMinor(quantity.replace("-", ""), unitCostMinor),
      balance: {
        branchId: change.branchId,
        variantId: change.variantId,
        onHand: onHandAfter,
        reserved: reservedAfter,
        available: availableAfter,
        avgCostMinor,
      },
    };
  }

  private async loadBalance(
    businessId: string,
    branchId: string,
    variantId: string,
    session: mongoose.ClientSession,
  ) {
    const existing = await StockBalanceModel.findOne({ businessId, branchId, variantId }).session(session);
    if (existing) return existing;
    try {
      const [created] = await StockBalanceModel.create(
        [
          {
            businessId,
            branchId,
            variantId,
            onHand: "0",
            reserved: "0",
            available: "0",
            avgCostMinor: 0,
            version: 0,
          },
        ],
        { session },
      );
      if (!created) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create stock balance");
      }
      return created;
    } catch (error) {
      if (this.isDuplicate(error)) {
        const raced = await StockBalanceModel.findOne({ businessId, branchId, variantId }).session(session);
        if (raced) return raced;
      }
      throw error;
    }
  }

  private remainingQuantity(reservation: {
    quantity: { toString(): string };
    consumedQuantity: { toString(): string };
    releasedQuantity: { toString(): string };
  }) {
    return subtractQuantities(
      subtractQuantities(reservation.quantity.toString(), reservation.consumedQuantity.toString()),
      reservation.releasedQuantity.toString(),
    );
  }

  private toPublicReservation(reservation: {
    _id: { toString(): string };
    branchId: { toString(): string };
    variantId: { toString(): string };
    quantity: { toString(): string };
    consumedQuantity: { toString(): string };
    releasedQuantity: { toString(): string };
    status: string;
    expiresAt?: Date | null;
    autoExpire: boolean;
  }) {
    return {
      id: reservation._id.toString(),
      branchId: reservation.branchId.toString(),
      variantId: reservation.variantId.toString(),
      quantity: reservation.quantity.toString(),
      consumedQuantity: reservation.consumedQuantity.toString(),
      releasedQuantity: reservation.releasedQuantity.toString(),
      remainingQuantity: this.remainingQuantity(reservation),
      status: reservation.status,
      autoExpire: reservation.autoExpire,
      expiresAt: reservation.expiresAt ?? null,
    };
  }

  private toPublicStock(available: string, threshold: string | null, visibility: string) {
    const inStock = compareQuantities(available, "0") > 0;
    const low = Boolean(threshold && inStock && compareQuantities(available, threshold) <= 0);
    if (visibility === "exact") {
      return { visibility, available };
    }
    if (visibility === "in_stock_out") {
      return { visibility, status: inStock ? "in_stock" : "out_of_stock" };
    }
    return { visibility: "availability", status: !inStock ? "out_of_stock" : low ? "low" : "available" };
  }

  private async requireTrackedVariant(businessId: string, variantId: string) {
    const variant = await ProductVariantModel.findOne({ _id: variantId, businessId, active: true });
    if (!variant) {
      throw new AppError(ErrorCode.NOT_FOUND, "Variant was not found");
    }
    const product = await ProductModel.findOne({ _id: variant.productId, businessId, active: true });
    if (!product) {
      throw new AppError(ErrorCode.NOT_FOUND, "Product was not found");
    }
    if (!product.trackInventory) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "This product does not track inventory");
    }
    const unit = await UnitModel.findOne({ _id: product.baseUnitId, businessId });
    if (!unit) {
      throw new AppError(ErrorCode.NOT_FOUND, "Base unit was not found");
    }
    return unit.precision;
  }

  private async requireBranch(businessId: string, branchId: string) {
    const branch = await BranchModel.findOne({ _id: branchId, businessId, status: "active" });
    if (!branch) {
      throw new AppError(ErrorCode.NOT_FOUND, "Branch was not found");
    }
    return branch;
  }

  private assertBranch(allowedBranchIds: BranchScope, branchId: string) {
    if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(branchId)) {
      throw new AppError(ErrorCode.BRANCH_FORBIDDEN, "You do not have access to this branch");
    }
  }

  private assertBranchFilter(allowedBranchIds: BranchScope, branchId?: string) {
    if (branchId) this.assertBranch(allowedBranchIds, branchId);
  }

  private branchQuery(allowedBranchIds: BranchScope, branchId?: string) {
    if (branchId) return { branchId };
    if (allowedBranchIds.length > 0) return { branchId: { $in: allowedBranchIds } };
    return {};
  }

  private assertPrecision(value: string, precision: number) {
    const fraction = value.split(".")[1] ?? "";
    if (fraction.length > precision) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, `Quantity exceeds unit precision of ${precision}`);
    }
  }

  private isDuplicate(error: unknown) {
    return Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);
  }
}

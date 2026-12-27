import { createHash } from "node:crypto";
import mongoose from "mongoose";
import {
  ErrorCode,
  type CancelSaleInput,
  type CreatePosSaleInput,
  type CreateSaleReturnInput,
} from "@retail/shared";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import { AuditLogModel } from "../audit/audit.model.js";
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
import { CounterModel, SaleModel, SaleReturnModel } from "./sale.models.js";
import { recordDashboardChange } from "../notifications/domainEvents.js";

type BranchScope = string[];

type PricedLine = {
  variantId: string;
  productId: string;
  name: string;
  sku: string;
  unitId: string;
  quantity: string;
  baseQuantity: string;
  unitPriceMinor: number;
  discountMinor: number;
  taxRateBps: number;
  grossMinor: number;
  taxMinor: number;
  lineTotalMinor: number;
  trackInventory: boolean;
};

export class SaleService {
  constructor(
    private readonly inventory: InventoryService,
    private readonly customers: CustomerService,
    private readonly accounting: AccountingService,
  ) {}

  async list(businessId: string, allowedBranchIds: BranchScope, branchId: string | undefined, page: number, limit: number) {
    if (branchId) this.assertBranch(allowedBranchIds, branchId);
    const filter = {
      businessId,
      ...(branchId ? { branchId } : allowedBranchIds.length > 0 ? { branchId: { $in: allowedBranchIds } } : {}),
    };
    const [total, sales] = await Promise.all([
      SaleModel.countDocuments(filter),
      SaleModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ]);
    return { total, sales: sales.map((sale) => this.toPublicSale(sale)) };
  }

  async get(businessId: string, saleId: string, allowedBranchIds: BranchScope) {
    const sale = await this.requireSale(businessId, saleId);
    this.assertBranch(allowedBranchIds, sale.branchId.toString());
    const returns = await SaleReturnModel.find({ businessId, saleId }).sort({ createdAt: 1 });
    return {
      ...this.toPublicSale(sale),
      receipt: await this.toReceipt(sale),
      returns: returns.map((entry) => this.toPublicReturn(entry)),
    };
  }

  async createPosSale(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    input: CreatePosSaleInput,
    requestId: string,
  ) {
    this.assertBranch(allowedBranchIds, input.branchId);
    const requestHash = this.hashRequest(input);
    if (input.idempotencyKey) {
      const existing = await SaleModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
        }
        return this.get(businessId, existing._id.toString(), allowedBranchIds);
      }
    }

    const branch = await BranchModel.findOne({ _id: input.branchId, businessId, status: "active" });
    if (!branch) {
      throw new AppError(ErrorCode.NOT_FOUND, "Branch was not found");
    }
    const customerId = input.customerId ?? null;
    if (customerId) {
      await this.customers.get(businessId, customerId);
    }

    const business = await BusinessModel.findById(businessId);
    const taxRateBps = business?.settings?.taxRateBps ?? 0;
    const priced = await this.priceLines(businessId, input.branchId, input.lines, taxRateBps);
    const subtotalMinor = priced.reduce((sum, line) => sum + line.grossMinor, 0);
    const discountMinor = priced.reduce((sum, line) => sum + line.discountMinor, 0);
    const taxMinor = priced.reduce((sum, line) => sum + line.taxMinor, 0);
    const totalMinor = priced.reduce((sum, line) => sum + line.lineTotalMinor, 0);
    const paidMinor = input.payments.reduce((sum, payment) => sum + payment.amountMinor, 0);
    if (paidMinor > totalMinor) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Payments cannot exceed the sale total");
    }
    const creditMinor = totalMinor - paidMinor;
    const walletPaidMinor = input.payments
      .filter((payment) => payment.method === "wallet")
      .reduce((sum, payment) => sum + payment.amountMinor, 0);
    if ((creditMinor > 0 || walletPaidMinor > 0) && !customerId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "A customer is required for wallet or credit sales");
    }

    const sale = await withTransaction(async (session) => {
      const receiptNumber = await this.nextReceiptNumber(businessId, session);
      const [created] = await SaleModel.create(
        [
          {
            businessId,
            branchId: input.branchId,
            cashierId: actorId,
            receiptNumber,
            source: "pos",
            status: "completed",
            paymentStatus: creditMinor === 0 ? "paid" : paidMinor === 0 ? "unpaid" : "partially_paid",
            fulfilmentStatus: "fulfilled",
            lines: priced.map((line) => ({
              ...line,
              returnedQuantity: "0",
              unitCostMinor: 0,
              cogsMinor: 0,
            })),
            payments: input.payments,
            subtotalMinor,
            discountMinor,
            taxMinor,
            totalMinor,
            paidMinor,
            creditMinor,
            creditRemainingMinor: creditMinor,
            cogsMinor: 0,
            returnedMinor: 0,
            refundedMinor: 0,
            ...(customerId ? { customerId } : {}),
            ...(input.note ? { note: input.note } : {}),
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey, requestHash } : {}),
          },
        ],
        { session },
      );
      if (!created) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create sale");
      }

      let cogsMinor = 0;
      for (const [index, line] of priced.entries()) {
        const saleLine = created.lines[index];
        if (!saleLine) continue;
        if (line.trackInventory) {
          const posted = await this.inventory.fulfilSale({
            businessId,
            branchId: input.branchId,
            variantId: line.variantId,
            baseQuantity: line.baseQuantity,
            actorId,
            sourceId: created._id.toString(),
            session,
          });
          saleLine.unitCostMinor = posted.unitCostMinor;
          saleLine.cogsMinor = posted.totalCostMinor;
          cogsMinor += posted.totalCostMinor;
        }
      }
      created.cogsMinor = cogsMinor;

      if (customerId && walletPaidMinor > 0) {
        await this.customers.postSaleWalletSpend(
          businessId,
          customerId,
          walletPaidMinor,
          actorId,
          created._id.toString(),
          session,
        );
      }
      if (customerId && creditMinor > 0) {
        await this.customers.postSaleCharge(
          businessId,
          customerId,
          creditMinor,
          actorId,
          created._id.toString(),
          session,
        );
      }
      await created.save({ session });
      const journalLines = [
        ...input.payments.map((payment) => ({
          accountCode: payment.method === "wallet" ? AccountCode.WALLET : this.accounting.cashOrBank(payment.method),
          debitMinor: payment.amountMinor,
        })),
        ...(creditMinor > 0 ? [{ accountCode: AccountCode.RECEIVABLE, debitMinor: creditMinor }] : []),
        ...(discountMinor > 0 ? [{ accountCode: AccountCode.DISCOUNT, debitMinor: discountMinor }] : []),
        { accountCode: AccountCode.REVENUE, creditMinor: subtotalMinor },
        ...(taxMinor > 0 ? [{ accountCode: AccountCode.TAX, creditMinor: taxMinor }] : []),
        ...(cogsMinor > 0
          ? [
              { accountCode: AccountCode.COGS, debitMinor: cogsMinor },
              { accountCode: AccountCode.INVENTORY, creditMinor: cogsMinor },
            ]
          : []),
      ];
      await this.accounting.post(
        businessId,
        actorId,
        {
          memo: `POS sale ${created.receiptNumber}`,
          sourceType: "sale",
          sourceId: created._id.toString(),
          eventKey: "create",
          lines: journalLines,
        },
        session,
      );
      const cashPaid = input.payments.filter((payment) => payment.method === "cash").reduce((sum, payment) => sum + payment.amountMinor, 0);
      await this.accounting.recordCashIfOpen(
        businessId,
        input.branchId,
        actorId,
        "in",
        cashPaid,
        "POS cash sale",
        "sale",
        created._id.toString(),
        session,
      );
      return created;
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "sale.create",
      entityType: "sale",
      entityId: sale._id.toString(),
      summary: `POS sale ${sale.receiptNumber} total ${sale.totalMinor}`,
      requestId,
    });
    await recordDashboardChange(businessId, sale.branchId.toString());
    return this.get(businessId, sale._id.toString(), allowedBranchIds);
  }

  async returnSale(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    saleId: string,
    input: CreateSaleReturnInput,
    requestId: string,
  ) {
    if (input.idempotencyKey) {
      const existing = await SaleReturnModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
      if (existing) {
        if (existing.saleId.toString() !== saleId) {
          throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
        }
        return this.get(businessId, saleId, allowedBranchIds);
      }
    }

    const sale = await this.requireSale(businessId, saleId);
    this.assertBranch(allowedBranchIds, sale.branchId.toString());
    if (sale.status !== "completed") {
      throw new AppError(ErrorCode.CONFLICT, "Only a completed sale can be returned");
    }

    await withTransaction(async (session) => {
      const current = await SaleModel.findOne({ _id: saleId, businessId, status: "completed" }).session(session);
      if (!current) {
        throw new AppError(ErrorCode.CONFLICT, "Only a completed sale can be returned");
      }
      const prepared = this.prepareReturnLines(current, input.lines);
      const totalMinor = prepared.reduce((sum, line) => sum + line.amountMinor, 0);
      const settlement = await this.previewReturnSettlement(businessId, current, totalMinor, input.refunds, session);

      const [created] = await SaleReturnModel.create(
        [
          {
            businessId,
            saleId,
            branchId: current.branchId,
            actorId,
            reason: input.reason,
            lines: prepared,
            refunds: input.refunds,
            totalMinor,
            receivableReducedMinor: settlement.receivableReducedMinor,
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
          },
        ],
        { session },
      );
      if (!created) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create sale return");
      }

      if (settlement.receivableReducedMinor > 0 && current.customerId) {
        await this.customers.postSaleReceivableReturn(
          businessId,
          current.customerId.toString(),
          settlement.receivableReducedMinor,
          actorId,
          created._id.toString(),
          session,
        );
        current.creditRemainingMinor -= settlement.receivableReducedMinor;
      }
      if (settlement.walletRefundMinor > 0 && current.customerId) {
        await this.customers.postSaleWalletRefund(
          businessId,
          current.customerId.toString(),
          settlement.walletRefundMinor,
          actorId,
          created._id.toString(),
          session,
        );
      }

      for (const line of prepared) {
        const saleLine = current.lines.id(line.saleLineId);
        if (!saleLine) continue;
        if (saleLine.trackInventory) {
          if (line.disposition === "restock") {
            await this.inventory.restockCustomerReturn({
              businessId,
              branchId: current.branchId.toString(),
              variantId: line.variantId,
              baseQuantity: line.baseQuantity,
              unitCostMinor: saleLine.unitCostMinor,
              actorId,
              sourceId: created._id.toString(),
              reason: input.reason,
              session,
            });
          } else {
            await this.inventory.recordDamagedCustomerReturn({
              businessId,
              branchId: current.branchId.toString(),
              variantId: line.variantId,
              baseQuantity: line.baseQuantity,
              unitCostMinor: saleLine.unitCostMinor,
              actorId,
              sourceId: created._id.toString(),
              reason: input.reason,
              session,
            });
          }
        }
        saleLine.returnedQuantity = addQuantities(saleLine.returnedQuantity.toString(), line.quantity);
      }

      current.returnedMinor += totalMinor;
      current.refundedMinor += settlement.refundedMinor;
      if (current.returnedMinor >= current.totalMinor) {
        current.paymentStatus = "refunded";
      }
      await current.save({ session });

      let restockCost = 0;
      for (const line of prepared) {
        const saleLine = current.lines.id(line.saleLineId);
        if (saleLine?.trackInventory && line.disposition === "restock") {
          restockCost += saleLine.unitCostMinor * Number(line.baseQuantity);
        }
      }
      restockCost = Math.round(restockCost);
      const refundLines = input.refunds.map((refund) => ({
        accountCode: refund.method === "wallet" ? AccountCode.WALLET : this.accounting.cashOrBank(refund.method),
        creditMinor: refund.amountMinor,
      }));
      await this.accounting.post(
        businessId,
        actorId,
        {
          memo: `Sale return ${current.receiptNumber}`,
          sourceType: "sale_return",
          sourceId: created._id.toString(),
          eventKey: "create",
          lines: [
            { accountCode: AccountCode.REVENUE, debitMinor: totalMinor },
            ...(settlement.receivableReducedMinor > 0
              ? [{ accountCode: AccountCode.RECEIVABLE, creditMinor: settlement.receivableReducedMinor }]
              : []),
            ...refundLines,
            ...(restockCost > 0
              ? [
                  { accountCode: AccountCode.INVENTORY, debitMinor: restockCost },
                  { accountCode: AccountCode.COGS, creditMinor: restockCost },
                ]
              : []),
          ],
        },
        session,
      );
      const cashRefund = input.refunds.filter((refund) => refund.method === "cash").reduce((sum, refund) => sum + refund.amountMinor, 0);
      await this.accounting.recordCashIfOpen(
        businessId,
        current.branchId.toString(),
        actorId,
        "out",
        cashRefund,
        "Sale return cash refund",
        "sale_return",
        created._id.toString(),
        session,
      );
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "sale.return",
      entityType: "sale",
      entityId: saleId,
      summary: `Returned items on sale ${sale.receiptNumber}`,
      requestId,
    });
    return this.get(businessId, saleId, allowedBranchIds);
  }

  async cancelSale(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    saleId: string,
    input: CancelSaleInput,
    requestId: string,
  ) {
    const sale = await this.requireSale(businessId, saleId);
    this.assertBranch(allowedBranchIds, sale.branchId.toString());
    if (sale.status !== "completed") {
      throw new AppError(ErrorCode.CONFLICT, "Sale is already cancelled");
    }
    if (sale.returnedMinor > 0) {
      throw new AppError(ErrorCode.CONFLICT, "A sale with returns cannot be cancelled");
    }

    await withTransaction(async (session) => {
      const current = await SaleModel.findOne({ _id: saleId, businessId, status: "completed" }).session(session);
      if (!current) {
        throw new AppError(ErrorCode.CONFLICT, "Sale is already cancelled");
      }
      if (current.returnedMinor > 0) {
        throw new AppError(ErrorCode.CONFLICT, "A sale with returns cannot be cancelled");
      }

      for (const line of current.lines) {
        if (!line.trackInventory) continue;
        await this.inventory.restockCustomerReturn({
          businessId,
          branchId: current.branchId.toString(),
          variantId: line.variantId.toString(),
          baseQuantity: line.baseQuantity.toString(),
          unitCostMinor: line.unitCostMinor,
          actorId,
          sourceId: current._id.toString(),
          reason: input.reason,
          session,
        });
      }

      const walletPaidMinor = current.payments
        .filter((payment) => payment.method === "wallet")
        .reduce((sum, payment) => sum + payment.amountMinor, 0);
      if (current.customerId && walletPaidMinor > 0) {
        await this.customers.postSaleWalletRefund(
          businessId,
          current.customerId.toString(),
          walletPaidMinor,
          actorId,
          current._id.toString(),
          session,
        );
      }
      if (current.customerId && current.creditRemainingMinor > 0) {
        const receivable = await this.customers.currentReceivable(
          businessId,
          current.customerId.toString(),
          session,
        );
        const reduceBy = Math.min(current.creditRemainingMinor, receivable);
        if (reduceBy > 0) {
          await this.customers.postSaleReceivableReturn(
            businessId,
            current.customerId.toString(),
            reduceBy,
            actorId,
            current._id.toString(),
            session,
          );
        }
        current.creditRemainingMinor = 0;
      }

      current.status = "cancelled";
      current.paymentStatus = "refunded";
      current.cancelReason = input.reason;
      current.returnedMinor = current.totalMinor;
      current.refundedMinor = current.paidMinor;
      await current.save({ session });
      const original = await this.accounting.findPosted(businessId, "sale", current._id.toString(), "create", session);
      if (original) {
        await this.accounting.reversePosted(businessId, actorId, original._id.toString(), input.reason, session);
      }
      const cashPaid = current.payments.filter((payment) => payment.method === "cash").reduce((sum, payment) => sum + payment.amountMinor, 0);
      await this.accounting.recordCashIfOpen(
        businessId,
        current.branchId.toString(),
        actorId,
        "out",
        cashPaid,
        "Cancelled sale cash refund",
        "sale_cancel",
        current._id.toString(),
        session,
      );
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "sale.cancel",
      entityType: "sale",
      entityId: saleId,
      summary: `Cancelled sale ${sale.receiptNumber}`,
      requestId,
    });
    return this.get(businessId, saleId, allowedBranchIds);
  }

  private async priceLines(
    businessId: string,
    branchId: string,
    lines: CreatePosSaleInput["lines"],
    taxRateBps: number,
  ): Promise<PricedLine[]> {
    const priced: PricedLine[] = [];
    for (const line of lines) {
      const variant = await ProductVariantModel.findOne({ _id: line.variantId, businessId, active: true });
      if (!variant) {
        throw new AppError(ErrorCode.NOT_FOUND, "Variant was not found");
      }
      const product = await ProductModel.findOne({ _id: variant.productId, businessId, active: true });
      if (!product) {
        throw new AppError(ErrorCode.NOT_FOUND, "Product was not found");
      }
      const unitId = line.unitId ?? product.saleUnitId?.toString() ?? product.baseUnitId.toString();
      const converted = await this.toBaseQuantity(businessId, product, unitId, line.quantity, product.trackInventory);
      const override = await BranchPriceOverrideModel.findOne({ businessId, branchId, variantId: line.variantId });
      const unitPriceMinor = override?.priceMinor ?? variant.defaultPriceMinor;
      const grossMinor = totalCostMinor(line.quantity, unitPriceMinor);
      if (line.discountMinor > grossMinor) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Discount cannot be greater than the line amount");
      }
      const taxableMinor = grossMinor - line.discountMinor;
      const taxMinor = taxMinorFromRate(taxableMinor, taxRateBps);
      priced.push({
        variantId: line.variantId,
        productId: product._id.toString(),
        name: product.name,
        sku: variant.sku,
        unitId,
        quantity: line.quantity,
        baseQuantity: converted.baseQuantity,
        unitPriceMinor,
        discountMinor: line.discountMinor,
        taxRateBps,
        grossMinor,
        taxMinor,
        lineTotalMinor: taxableMinor + taxMinor,
        trackInventory: product.trackInventory,
      });
    }
    return priced;
  }

  private async toBaseQuantity(
    businessId: string,
    product: { baseUnitId: { toString(): string }; trackInventory: boolean },
    unitId: string,
    quantity: string,
    trackInventory: boolean,
  ) {
    const baseUnit = await UnitModel.findOne({ _id: product.baseUnitId.toString(), businessId });
    const unit = await UnitModel.findOne({ _id: unitId, businessId });
    if (!baseUnit || !unit) {
      throw new AppError(ErrorCode.NOT_FOUND, "Unit was not found");
    }
    this.assertPrecision(quantity, unit.precision);
    if (unit.dimension !== baseUnit.dimension) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Sale unit must match the base unit dimension");
    }
    if (unitId === product.baseUnitId.toString()) {
      return { baseQuantity: quantity };
    }
    const conversion = await UnitConversionModel.findOne({
      businessId,
      $or: [
        { fromUnitId: unitId, toUnitId: product.baseUnitId.toString() },
        { fromUnitId: product.baseUnitId.toString(), toUnitId: unitId },
      ],
    });
    if (!conversion) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "A conversion between this unit and the base unit is required");
    }
    const factor = conversion.factor.toString();
    const baseQuantity =
      conversion.fromUnitId.toString() === unitId
        ? multiplyQuantities(quantity, factor)
        : divideQuantities(quantity, factor);
    if (trackInventory) this.assertPrecision(baseQuantity, baseUnit.precision);
    return { baseQuantity };
  }

  private prepareReturnLines(
    sale: {
      lines: Array<{
        _id: { toString(): string };
        variantId: { toString(): string };
        quantity: { toString(): string };
        baseQuantity: { toString(): string };
        returnedQuantity: { toString(): string };
        lineTotalMinor: number;
        unitCostMinor: number;
      }> & { id: (id: string) => { returnedQuantity: { toString(): string } } | null };
    },
    lines: CreateSaleReturnInput["lines"],
  ) {
    const seen = new Set<string>();
    return lines.map((line) => {
      if (seen.has(line.saleLineId)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "A return cannot repeat the same sale line");
      }
      seen.add(line.saleLineId);
      const saleLine = sale.lines.find((entry) => entry._id.toString() === line.saleLineId);
      if (!saleLine) {
        throw new AppError(ErrorCode.NOT_FOUND, "Sale line was not found");
      }
      const remaining = subtractQuantities(saleLine.quantity.toString(), saleLine.returnedQuantity.toString());
      if (compareQuantities(line.quantity, remaining) > 0) {
        throw new AppError(ErrorCode.CONFLICT, "Cannot return more than the remaining sold quantity");
      }
      const alreadyReturned = saleLine.returnedQuantity.toString();
      const nextReturned = addQuantities(alreadyReturned, line.quantity);
      const previousValue = proportionalMinor(saleLine.lineTotalMinor, alreadyReturned, saleLine.quantity.toString());
      const nextValue =
        compareQuantities(nextReturned, saleLine.quantity.toString()) === 0
          ? saleLine.lineTotalMinor
          : proportionalMinor(saleLine.lineTotalMinor, nextReturned, saleLine.quantity.toString());
      const baseQuantity =
        compareQuantities(line.quantity, saleLine.quantity.toString()) === 0
          ? saleLine.baseQuantity.toString()
          : multiplyQuantities(
              saleLine.baseQuantity.toString(),
              divideQuantities(line.quantity, saleLine.quantity.toString()),
            );
      return {
        saleLineId: line.saleLineId,
        variantId: saleLine.variantId.toString(),
        quantity: line.quantity,
        baseQuantity,
        disposition: line.disposition,
        amountMinor: nextValue - previousValue,
        unitCostMinor: saleLine.unitCostMinor,
      };
    });
  }

  private async previewReturnSettlement(
    businessId: string,
    sale: {
      customerId?: { toString(): string } | null;
      creditRemainingMinor: number;
    },
    totalMinor: number,
    refunds: CreateSaleReturnInput["refunds"],
    session: mongoose.ClientSession,
  ) {
    let receivableReducedMinor = 0;
    if (sale.customerId && sale.creditRemainingMinor > 0) {
      const receivable = await this.customers.currentReceivable(businessId, sale.customerId.toString(), session);
      receivableReducedMinor = Math.min(totalMinor, sale.creditRemainingMinor, receivable);
    }
    const refundDueMinor = totalMinor - receivableReducedMinor;
    const refundedMinor = refunds.reduce((sum, refund) => sum + refund.amountMinor, 0);
    if (refundedMinor !== refundDueMinor) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        "Refunds must equal the returned amount after any unpaid credit is reduced",
      );
    }
    const walletRefundMinor = refunds
      .filter((refund) => refund.method === "wallet")
      .reduce((sum, refund) => sum + refund.amountMinor, 0);
    if (walletRefundMinor > 0 && !sale.customerId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "A customer is required for a wallet refund");
    }
    return { receivableReducedMinor, refundedMinor, walletRefundMinor };
  }

  private async nextReceiptNumber(businessId: string, session: mongoose.ClientSession) {
    const counter = await CounterModel.findOneAndUpdate(
      { businessId, name: "pos_receipt" },
      { $inc: { value: 1 } },
      { returnDocument: "after", upsert: true, session },
    );
    const value = counter?.value ?? 1;
    return `POS-${String(value).padStart(6, "0")}`;
  }

  private async requireSale(businessId: string, saleId: string) {
    const sale = await SaleModel.findOne({ _id: saleId, businessId });
    if (!sale) {
      throw new AppError(ErrorCode.NOT_FOUND, "Sale was not found");
    }
    return sale;
  }

  private async toReceipt(sale: {
    receiptNumber: string;
    createdAt?: Date;
    branchId: { toString(): string };
    cashierId: { toString(): string };
    customerId?: { toString(): string } | null;
    lines: Array<{
      name: string;
      sku: string;
      quantity: { toString(): string };
      unitPriceMinor: number;
      discountMinor: number;
      taxMinor: number;
      lineTotalMinor: number;
    }>;
    payments: Array<{ method: string; amountMinor: number }>;
    subtotalMinor: number;
    discountMinor: number;
    taxMinor: number;
    totalMinor: number;
    paidMinor: number;
    creditMinor: number;
    businessId: { toString(): string };
  }) {
    const business = await BusinessModel.findById(sale.businessId);
    const branch = await BranchModel.findById(sale.branchId);
    return {
      businessName: business?.name ?? null,
      branchName: branch?.name ?? null,
      receiptNumber: sale.receiptNumber,
      soldAt: sale.createdAt ?? null,
      cashierId: sale.cashierId.toString(),
      customerId: sale.customerId?.toString() ?? null,
      lines: sale.lines.map((line) => ({
        name: line.name,
        sku: line.sku,
        quantity: line.quantity.toString(),
        unitPriceMinor: line.unitPriceMinor,
        discountMinor: line.discountMinor,
        taxMinor: line.taxMinor,
        lineTotalMinor: line.lineTotalMinor,
      })),
      payments: sale.payments,
      subtotalMinor: sale.subtotalMinor,
      discountMinor: sale.discountMinor,
      taxMinor: sale.taxMinor,
      totalMinor: sale.totalMinor,
      paidMinor: sale.paidMinor,
      creditMinor: sale.creditMinor,
      note: "Receipt data for reprint. Legal invoice format is not claimed.",
    };
  }

  private toPublicSale(sale: {
    _id: { toString(): string };
    branchId: { toString(): string };
    cashierId: { toString(): string };
    customerId?: { toString(): string } | null;
    receiptNumber: string;
    source: string;
    status: string;
    paymentStatus: string;
    fulfilmentStatus: string;
    lines: Array<{
      _id: { toString(): string };
      variantId: { toString(): string };
      productId: { toString(): string };
      name: string;
      sku: string;
      unitId: { toString(): string };
      quantity: { toString(): string };
      baseQuantity: { toString(): string };
      returnedQuantity: { toString(): string };
      unitPriceMinor: number;
      discountMinor: number;
      taxRateBps: number;
      grossMinor: number;
      taxMinor: number;
      lineTotalMinor: number;
      unitCostMinor: number;
      cogsMinor: number;
    }>;
    payments: Array<{ method: string; amountMinor: number }>;
    subtotalMinor: number;
    discountMinor: number;
    taxMinor: number;
    totalMinor: number;
    paidMinor: number;
    creditMinor: number;
    creditRemainingMinor: number;
    cogsMinor: number;
    returnedMinor: number;
    refundedMinor: number;
    note?: string | null;
    cancelReason?: string | null;
    createdAt?: Date;
  }) {
    return {
      id: sale._id.toString(),
      branchId: sale.branchId.toString(),
      cashierId: sale.cashierId.toString(),
      customerId: sale.customerId?.toString() ?? null,
      receiptNumber: sale.receiptNumber,
      source: sale.source,
      status: sale.status,
      paymentStatus: sale.paymentStatus,
      fulfilmentStatus: sale.fulfilmentStatus,
      lines: sale.lines.map((line) => ({
        id: line._id.toString(),
        variantId: line.variantId.toString(),
        productId: line.productId.toString(),
        name: line.name,
        sku: line.sku,
        unitId: line.unitId.toString(),
        quantity: line.quantity.toString(),
        baseQuantity: line.baseQuantity.toString(),
        returnedQuantity: line.returnedQuantity.toString(),
        unitPriceMinor: line.unitPriceMinor,
        discountMinor: line.discountMinor,
        taxRateBps: line.taxRateBps,
        grossMinor: line.grossMinor,
        taxMinor: line.taxMinor,
        lineTotalMinor: line.lineTotalMinor,
        unitCostMinor: line.unitCostMinor,
        cogsMinor: line.cogsMinor,
      })),
      payments: sale.payments,
      subtotalMinor: sale.subtotalMinor,
      discountMinor: sale.discountMinor,
      taxMinor: sale.taxMinor,
      totalMinor: sale.totalMinor,
      paidMinor: sale.paidMinor,
      creditMinor: sale.creditMinor,
      creditRemainingMinor: sale.creditRemainingMinor,
      cogsMinor: sale.cogsMinor,
      returnedMinor: sale.returnedMinor,
      refundedMinor: sale.refundedMinor,
      note: sale.note ?? null,
      cancelReason: sale.cancelReason ?? null,
      createdAt: sale.createdAt ?? null,
    };
  }

  private toPublicReturn(entry: {
    _id: { toString(): string };
    reason: string;
    totalMinor: number;
    receivableReducedMinor: number;
    refunds: Array<{ method: string; amountMinor: number }>;
    lines: Array<{
      saleLineId: { toString(): string };
      quantity: { toString(): string };
      disposition: string;
      amountMinor: number;
    }>;
    createdAt?: Date;
  }) {
    return {
      id: entry._id.toString(),
      reason: entry.reason,
      totalMinor: entry.totalMinor,
      receivableReducedMinor: entry.receivableReducedMinor,
      refunds: entry.refunds,
      lines: entry.lines.map((line) => ({
        saleLineId: line.saleLineId.toString(),
        quantity: line.quantity.toString(),
        disposition: line.disposition,
        amountMinor: line.amountMinor,
      })),
      createdAt: entry.createdAt ?? null,
    };
  }

  private hashRequest(input: CreatePosSaleInput) {
    return createHash("sha256").update(JSON.stringify(input)).digest("hex");
  }

  private assertBranch(allowedBranchIds: BranchScope, branchId: string) {
    if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(branchId)) {
      throw new AppError(ErrorCode.BRANCH_FORBIDDEN, "You do not have access to this branch");
    }
  }

  private assertPrecision(value: string, precision: number) {
    const fraction = value.split(".")[1] ?? "";
    if (fraction.length > precision) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, `Quantity exceeds unit precision of ${precision}`);
    }
  }
}

import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  ErrorCode,
  type CreatePurchaseInput,
  type CreateSupplierInput,
  type ReceivePurchaseInput,
  type SupplierAdjustmentInput,
  type SupplierPaymentInput,
  type SupplierReturnInput,
  type UpdateSupplierInput,
} from "@retail/shared";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import { AuditLogModel } from "../audit/audit.model.js";
import { BranchModel } from "../business/branch.model.js";
import { ProductModel, ProductVariantModel, UnitConversionModel, UnitModel } from "../catalog/catalog.models.js";
import type { InventoryService } from "../inventory/inventory.service.js";
import { AccountCode, type AccountingService } from "../accounting/accounting.service.js";
import {
  addQuantities,
  compareQuantities,
  divideQuantities,
  isZeroQuantity,
  multiplyQuantities,
  proportionalMinor,
  subtractQuantities,
  taxMinorFromRate,
  totalCostMinor,
  unitCostFromTotal,
} from "../inventory/quantity.js";
import { FileModel } from "../storage/file.model.js";
import { requireMatchingFileMime } from "../storage/fileType.js";
import type { ObjectStorage } from "../storage/objectStorage.js";
import {
  GoodsReceiptModel,
  PurchaseOrderModel,
  PurchasePaymentModel,
  SupplierLedgerModel,
  SupplierModel,
  SupplierReturnModel,
} from "./purchasing.models.js";

type BranchScope = string[];

const allowedAttachmentMimes = new Set(["application/pdf", "image/jpeg", "image/png", "image/webp"]);
const maxAttachmentBytes = 2 * 1024 * 1024;

export class PurchasingService {
  constructor(
    private readonly inventory: InventoryService,
    private readonly storage: ObjectStorage,
    private readonly accounting: AccountingService,
  ) {}

  async listSuppliers(businessId: string) {
    const suppliers = await SupplierModel.find({ businessId }).sort({ name: 1 });
    return suppliers.map((supplier) => this.toPublicSupplier(supplier));
  }

  async getSupplier(businessId: string, supplierId: string) {
    return this.toPublicSupplier(await this.requireSupplier(businessId, supplierId));
  }

  async createSupplier(businessId: string, actorId: string, input: CreateSupplierInput, requestId: string) {
    const supplier = await withTransaction(async (session) => {
      const [created] = await SupplierModel.create(
        [
          {
            businessId,
            name: input.name,
            openingBalanceMinor: input.openingBalanceMinor,
            balanceMinor: 0,
            active: true,
            ...(input.phone ? { phone: input.phone } : {}),
            ...(input.email ? { email: input.email } : {}),
            ...(input.address ? { address: input.address } : {}),
            ...(input.notes ? { notes: input.notes } : {}),
          },
        ],
        { session },
      );
      if (!created) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create supplier");
      }
      if (input.openingBalanceMinor !== 0) {
        const balanceMinor = await this.postLedger({
          businessId,
          supplierId: created._id.toString(),
          type: "opening",
          amountMinor: input.openingBalanceMinor,
          sourceType: "supplier",
          sourceId: created._id.toString(),
          actorId,
          reason: "Opening balance",
          session,
          expectedBalance: 0,
        });
        created.balanceMinor = balanceMinor;
      }
      return created;
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "supplier.create",
      entityType: "supplier",
      entityId: supplier._id.toString(),
      summary: `Created supplier ${input.name}`,
      requestId,
    });
    return this.toPublicSupplier(supplier);
  }

  async updateSupplier(businessId: string, supplierId: string, input: UpdateSupplierInput) {
    const supplier = await this.requireSupplier(businessId, supplierId);
    if (input.name) supplier.name = input.name;
    if (input.phone === null) supplier.set("phone", undefined);
    if (typeof input.phone === "string") supplier.phone = input.phone;
    if (input.email === null) supplier.set("email", undefined);
    if (typeof input.email === "string") supplier.email = input.email;
    if (input.address === null) supplier.set("address", undefined);
    if (typeof input.address === "string") supplier.address = input.address;
    if (input.notes === null) supplier.set("notes", undefined);
    if (typeof input.notes === "string") supplier.notes = input.notes;
    if (input.active !== undefined) supplier.active = input.active;
    await supplier.save();
    return this.toPublicSupplier(supplier);
  }

  async statement(businessId: string, supplierId: string) {
    const supplier = await this.requireSupplier(businessId, supplierId);
    const entries = await SupplierLedgerModel.find({ businessId, supplierId }).sort({ createdAt: 1 });
    return {
      supplier: this.toPublicSupplier(supplier),
      balanceMinor: supplier.balanceMinor,
      entries: entries.map((entry) => ({
        id: entry._id.toString(),
        type: entry.type,
        amountMinor: entry.amountMinor,
        balanceAfterMinor: entry.balanceAfterMinor,
        sourceType: entry.sourceType,
        sourceId: entry.sourceId,
        reason: entry.reason ?? null,
        createdAt: entry.createdAt,
      })),
    };
  }

  async adjustSupplier(
    businessId: string,
    actorId: string,
    supplierId: string,
    input: SupplierAdjustmentInput,
    requestId: string,
  ) {
    const amount = input.direction === "increase" ? input.amountMinor : -input.amountMinor;
    const balanceMinor = await withTransaction(async (session) => {
      await this.requireSupplier(businessId, supplierId, session);
      return this.postLedger({
        businessId,
        supplierId,
        type: "adjustment",
        amountMinor: amount,
        sourceType: "supplier_adjustment",
        sourceId: supplierId,
        actorId,
        reason: input.reason,
        session,
      });
    });
    await AuditLogModel.create({
      actorId,
      businessId,
      action: "supplier.adjust",
      entityType: "supplier",
      entityId: supplierId,
      summary: `${input.direction} supplier balance by ${input.amountMinor}`,
      requestId,
    });
    return { supplierId, balanceMinor };
  }

  async listPurchases(businessId: string, allowedBranchIds: BranchScope, supplierId?: string, status?: string) {
    const filter: Record<string, unknown> = {
      businessId,
      ...this.branchQuery(allowedBranchIds),
    };
    if (supplierId) filter.supplierId = supplierId;
    if (status) filter.status = status;
    const purchases = await PurchaseOrderModel.find(filter).sort({ createdAt: -1 }).limit(100);
    return purchases.map((purchase) => this.toPublicPurchase(purchase));
  }

  async getPurchase(businessId: string, purchaseId: string, allowedBranchIds: BranchScope) {
    const purchase = await this.requirePurchase(businessId, purchaseId, allowedBranchIds);
    const receipts = await GoodsReceiptModel.find({ businessId, purchaseId }).sort({ createdAt: 1 });
    return {
      ...this.toPublicPurchase(purchase),
      receipts: receipts.map((receipt) => ({
        id: receipt._id.toString(),
        totalMinor: receipt.totalMinor,
        createdAt: receipt.createdAt,
        lines: receipt.lines.map((line) => ({
          variantId: line.variantId.toString(),
          quantity: line.quantity.toString(),
          baseQuantity: line.baseQuantity.toString(),
          valueMinor: line.valueMinor,
          unitCostMinor: line.unitCostMinor,
        })),
      })),
    };
  }

  async createPurchase(
    businessId: string,
    actorId: string,
    input: CreatePurchaseInput,
    allowedBranchIds: BranchScope,
    requestId: string,
  ) {
    this.assertBranch(allowedBranchIds, input.branchId);
    if (input.idempotencyKey) {
      const existing = await PurchaseOrderModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
      if (existing) {
        this.assertSamePurchase(existing, input);
        return this.toPublicPurchase(existing);
      }
    }

    const purchase = await withTransaction(async (session) => {
      await this.requireActiveSupplier(businessId, input.supplierId, session);
      await this.requireBranch(businessId, input.branchId, session);
      const lines = await this.priceLines(businessId, input.lines);
      const totals = lines.reduce(
        (sum, line) => ({
          subtotalMinor: sum.subtotalMinor + line.grossMinor,
          discountMinor: sum.discountMinor + line.discountMinor,
          taxMinor: sum.taxMinor + line.taxMinor,
          totalMinor: sum.totalMinor + line.lineTotalMinor,
        }),
        { subtotalMinor: 0, discountMinor: 0, taxMinor: 0, totalMinor: 0 },
      );
      const [created] = await PurchaseOrderModel.create(
        [
          {
            businessId,
            supplierId: input.supplierId,
            branchId: input.branchId,
            status: "open",
            ...(input.invoiceNumber ? { invoiceNumber: input.invoiceNumber } : {}),
            ...(input.invoiceDate ? { invoiceDate: new Date(`${input.invoiceDate}T00:00:00.000Z`) } : {}),
            ...totals,
            receivedValueMinor: 0,
            paidMinor: 0,
            returnedMinor: 0,
            lines,
            createdBy: actorId,
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
          },
        ],
        { session },
      );
      if (!created) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create purchase");
      }
      if (input.receiveNow) {
        await this.receiveInSession(
          businessId,
          actorId,
          created,
          {
            lines: lines.map((line) => ({
              variantId: line.variantId.toString(),
              quantity: line.quantity.toString(),
            })),
          },
          session,
        );
      }
      return created;
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "purchase.create",
      entityType: "purchase",
      entityId: purchase._id.toString(),
      summary: input.receiveNow ? "Created and received a direct purchase" : "Created a purchase order",
      requestId,
    });
    const saved = await PurchaseOrderModel.findById(purchase._id);
    return this.toPublicPurchase(saved ?? purchase);
  }

  async receive(
    businessId: string,
    actorId: string,
    purchaseId: string,
    input: ReceivePurchaseInput,
    allowedBranchIds: BranchScope,
    requestId: string,
  ) {
    if (input.idempotencyKey) {
      const existing = await GoodsReceiptModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
      if (existing) {
        if (existing.purchaseId.toString() !== purchaseId) {
          throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
        }
        const purchase = await this.requirePurchase(businessId, purchaseId, allowedBranchIds);
        return { purchase: this.toPublicPurchase(purchase), receiptId: existing._id.toString() };
      }
    }

    const result = await withTransaction(async (session) => {
      const purchase = await PurchaseOrderModel.findOne({ _id: purchaseId, businessId }).session(session);
      if (!purchase) {
        throw new AppError(ErrorCode.NOT_FOUND, "Purchase was not found");
      }
      this.assertBranch(allowedBranchIds, purchase.branchId.toString());
      const receipt = await this.receiveInSession(businessId, actorId, purchase, input, session);
      if (receipt.totalMinor > 0) {
        await this.accounting.post(
          businessId,
          actorId,
          {
            memo: "Goods receipt",
            sourceType: "goods_receipt",
            sourceId: receipt.id,
            eventKey: "create",
            lines: [
              { accountCode: AccountCode.INVENTORY, debitMinor: receipt.totalMinor },
              { accountCode: AccountCode.PAYABLE, creditMinor: receipt.totalMinor },
            ],
          },
          session,
        );
      }
      return { purchase, receiptId: receipt.id };
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "purchase.receive",
      entityType: "goodsReceipt",
      entityId: result.receiptId,
      summary: "Received purchase goods",
      requestId,
    });
    return { purchase: this.toPublicPurchase(result.purchase), receiptId: result.receiptId };
  }

  async cancelPurchase(
    businessId: string,
    actorId: string,
    purchaseId: string,
    allowedBranchIds: BranchScope,
    requestId: string,
  ) {
    const purchase = await this.requirePurchase(businessId, purchaseId, allowedBranchIds);
    if (purchase.status !== "open" || purchase.receivedValueMinor !== 0) {
      throw new AppError(ErrorCode.CONFLICT, "Only an unreceived purchase can be cancelled");
    }
    purchase.status = "cancelled";
    await purchase.save();
    await AuditLogModel.create({
      actorId,
      businessId,
      action: "purchase.cancel",
      entityType: "purchase",
      entityId: purchaseId,
      summary: "Cancelled purchase order",
      requestId,
    });
    return this.toPublicPurchase(purchase);
  }

  async pay(
    businessId: string,
    actorId: string,
    input: SupplierPaymentInput,
    allowedBranchIds: BranchScope,
    requestId: string,
  ) {
    if (input.idempotencyKey) {
      const existing = await PurchasePaymentModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
      if (existing) {
        if (existing.supplierId.toString() !== input.supplierId || existing.amountMinor !== input.amountMinor) {
          throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
        }
        const supplier = await this.requireSupplier(businessId, input.supplierId);
        return { paymentId: existing._id.toString(), balanceMinor: supplier.balanceMinor };
      }
    }

    const payment = await withTransaction(async (session) => {
      const supplier = await this.requireSupplier(businessId, input.supplierId, session);
      if (supplier.balanceMinor <= 0) {
        throw new AppError(ErrorCode.CONFLICT, "This supplier has nothing outstanding");
      }
      if (input.amountMinor > supplier.balanceMinor) {
        throw new AppError(ErrorCode.CONFLICT, "Payment is greater than the supplier balance");
      }
      if (input.purchaseId) {
        const purchase = await PurchaseOrderModel.findOne({
          _id: input.purchaseId,
          businessId,
          supplierId: input.supplierId,
        }).session(session);
        if (!purchase) {
          throw new AppError(ErrorCode.NOT_FOUND, "Purchase was not found");
        }
        this.assertBranch(allowedBranchIds, purchase.branchId.toString());
        const remaining = purchase.receivedValueMinor - purchase.paidMinor - purchase.returnedMinor;
        if (input.amountMinor > remaining) {
          throw new AppError(ErrorCode.CONFLICT, "Payment is greater than the unpaid received amount");
        }
        purchase.paidMinor += input.amountMinor;
        await purchase.save({ session });
      }
      const [created] = await PurchasePaymentModel.create(
        [
          {
            businessId,
            supplierId: input.supplierId,
            amountMinor: input.amountMinor,
            method: input.method,
            paidBy: actorId,
            ...(input.purchaseId ? { purchaseId: input.purchaseId } : {}),
            ...(input.note ? { note: input.note } : {}),
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
          },
        ],
        { session },
      );
      if (!created) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to record supplier payment");
      }
      const balanceMinor = await this.postLedger({
        businessId,
        supplierId: input.supplierId,
        type: "payment",
        amountMinor: -input.amountMinor,
        sourceType: "supplier_payment",
        sourceId: created._id.toString(),
        actorId,
        ...(input.note ? { reason: input.note } : {}),
        session,
      });
      await this.accounting.post(
        businessId,
        actorId,
        {
          memo: "Supplier payment",
          sourceType: "supplier_payment",
          sourceId: created._id.toString(),
          eventKey: "create",
          lines: [
            { accountCode: AccountCode.PAYABLE, debitMinor: input.amountMinor },
            { accountCode: this.accounting.cashOrBank(input.method), creditMinor: input.amountMinor },
          ],
        },
        session,
      );
      if (input.method === "cash" && input.purchaseId) {
        const paidPurchase = await PurchaseOrderModel.findOne({ _id: input.purchaseId, businessId }).session(session);
        if (paidPurchase) {
          await this.accounting.recordCashIfOpen(
            businessId,
            paidPurchase.branchId.toString(),
            actorId,
            "out",
            input.amountMinor,
            "Supplier cash payment",
            "supplier_payment",
            created._id.toString(),
            session,
          );
        }
      }
      return { paymentId: created._id.toString(), balanceMinor };
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "supplier.pay",
      entityType: "supplierPayment",
      entityId: payment.paymentId,
      summary: `Paid supplier ${input.amountMinor}`,
      requestId,
    });
    return payment;
  }

  async returnGoods(
    businessId: string,
    actorId: string,
    input: SupplierReturnInput,
    allowedBranchIds: BranchScope,
    requestId: string,
  ) {
    this.assertBranch(allowedBranchIds, input.branchId);
    if (input.idempotencyKey) {
      const existing = await SupplierReturnModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
      if (existing) {
        if (existing.supplierId.toString() !== input.supplierId) {
          throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
        }
        const supplier = await this.requireSupplier(businessId, input.supplierId);
        return { returnId: existing._id.toString(), totalMinor: existing.totalMinor, balanceMinor: supplier.balanceMinor };
      }
    }

    const result = await withTransaction(async (session) => {
      await this.requireSupplier(businessId, input.supplierId, session);
      await this.requireBranch(businessId, input.branchId, session);
      const purchase = input.purchaseId
        ? await PurchaseOrderModel.findOne({
            _id: input.purchaseId,
            businessId,
            supplierId: input.supplierId,
          }).session(session)
        : null;
      if (input.purchaseId && !purchase) {
        throw new AppError(ErrorCode.NOT_FOUND, "Purchase was not found");
      }
      if (purchase && purchase.branchId.toString() !== input.branchId) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Return goods from the branch that received them");
      }

      const seen = new Set<string>();
      const returnId = new mongoose.Types.ObjectId();
      const lines = [];
      let totalMinor = 0;
      for (const line of input.lines) {
        if (seen.has(line.variantId)) {
          throw new AppError(ErrorCode.VALIDATION_ERROR, "A return cannot repeat the same variant");
        }
        seen.add(line.variantId);
        const converted = await this.toBaseQuantity(businessId, line.variantId, line.unitId, line.quantity);
        if (purchase) {
          const purchaseLine = purchase.lines.find((item) => item.variantId.toString() === line.variantId);
          if (!purchaseLine) {
            throw new AppError(ErrorCode.VALIDATION_ERROR, "Return variant is not on this purchase");
          }
          const remaining = subtractQuantities(
            purchaseLine.receivedBaseQuantity.toString(),
            purchaseLine.returnedBaseQuantity.toString(),
          );
          if (compareQuantities(converted.baseQuantity, remaining) > 0) {
            throw new AppError(ErrorCode.CONFLICT, "Return quantity is greater than received stock for this purchase");
          }
          purchaseLine.returnedBaseQuantity = addQuantities(
            purchaseLine.returnedBaseQuantity.toString(),
            converted.baseQuantity,
          );
        }
        const posted = await this.inventory.returnToSupplier({
          businessId,
          branchId: input.branchId,
          variantId: line.variantId,
          baseQuantity: converted.baseQuantity,
          actorId,
          sourceId: returnId.toString(),
          reason: input.reason,
          session,
        });
        totalMinor += posted.totalCostMinor;
        lines.push({
          variantId: line.variantId,
          unitId: line.unitId,
          quantity: line.quantity,
          baseQuantity: converted.baseQuantity,
          unitCostMinor: posted.unitCostMinor,
          valueMinor: posted.totalCostMinor,
        });
      }

      const [created] = await SupplierReturnModel.create(
        [
          {
            _id: returnId,
            businessId,
            supplierId: input.supplierId,
            branchId: input.branchId,
            reason: input.reason,
            lines,
            totalMinor,
            returnedBy: actorId,
            ...(input.purchaseId ? { purchaseId: input.purchaseId } : {}),
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
          },
        ],
        { session },
      );
      if (!created) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to record supplier return");
      }
      if (purchase) {
        purchase.returnedMinor += totalMinor;
        purchase.markModified("lines");
        await purchase.save({ session });
      }
      const balanceMinor = await this.postLedger({
        businessId,
        supplierId: input.supplierId,
        type: "supplier_return",
        amountMinor: -totalMinor,
        sourceType: "supplier_return",
        sourceId: created._id.toString(),
        actorId,
        reason: input.reason,
        session,
      });
      if (totalMinor > 0) {
        await this.accounting.post(
          businessId,
          actorId,
          {
            memo: "Supplier return",
            sourceType: "supplier_return",
            sourceId: created._id.toString(),
            eventKey: "create",
            lines: [
              { accountCode: AccountCode.PAYABLE, debitMinor: totalMinor },
              { accountCode: AccountCode.INVENTORY, creditMinor: totalMinor },
            ],
          },
          session,
        );
      }
      return { returnId: created._id.toString(), totalMinor, balanceMinor };
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "supplier.return",
      entityType: "supplierReturn",
      entityId: result.returnId,
      summary: `Returned goods worth ${result.totalMinor}`,
      requestId,
    });
    return result;
  }

  async addAttachment(
    businessId: string,
    actorId: string,
    purchaseId: string,
    allowedBranchIds: BranchScope,
    file: { buffer: Buffer; mimetype: string; size: number },
  ) {
    const purchase = await this.requirePurchase(businessId, purchaseId, allowedBranchIds);
    requireMatchingFileMime(
      file.buffer,
      file.mimetype,
      allowedAttachmentMimes,
      "Only PDF, JPEG, PNG, and WebP files are allowed",
    );
    if (file.size <= 0 || file.size > maxAttachmentBytes) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Attachment must be between 1 byte and 2 MB");
    }
    const count = await FileModel.countDocuments({ businessId, ownerType: "purchase", ownerId: purchase._id });
    if (count >= 5) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "A purchase can have at most 5 attachments");
    }
    const extension =
      file.mimetype === "application/pdf"
        ? "pdf"
        : file.mimetype === "image/png"
          ? "png"
          : file.mimetype === "image/webp"
            ? "webp"
            : "jpg";
    const storageKey = `${businessId}/purchases/${purchaseId}/${randomUUID()}.${extension}`;
    const stored = await this.storage.put(storageKey, file.buffer, file.mimetype);
    const record = await FileModel.create({
      businessId,
      ownerType: "purchase",
      ownerId: purchase._id,
      storageKey: stored.key,
      mime: stored.mime,
      size: stored.size,
      checksum: stored.checksum,
      createdBy: actorId,
    });
    return { fileId: record._id.toString(), mime: record.mime, size: record.size };
  }

  async listAttachments(businessId: string, purchaseId: string, allowedBranchIds: BranchScope) {
    const purchase = await this.requirePurchase(businessId, purchaseId, allowedBranchIds);
    const files = await FileModel.find({ businessId, ownerType: "purchase", ownerId: purchase._id }).sort({
      createdAt: 1,
    });
    return files.map((file) => ({
      fileId: file._id.toString(),
      mime: file.mime,
      size: file.size,
      createdAt: file.createdAt,
    }));
  }

  async readAttachment(businessId: string, purchaseId: string, fileId: string, allowedBranchIds: BranchScope) {
    const purchase = await this.requirePurchase(businessId, purchaseId, allowedBranchIds);
    const file = await FileModel.findOne({
      _id: fileId,
      businessId,
      ownerType: "purchase",
      ownerId: purchase._id,
    });
    if (!file) {
      throw new AppError(ErrorCode.NOT_FOUND, "Attachment was not found");
    }
    return { mime: file.mime, body: await this.storage.read(file.storageKey) };
  }

  private async receiveInSession(
    businessId: string,
    actorId: string,
    purchase: {
      _id: { toString(): string };
      businessId: { toString(): string };
      supplierId: { toString(): string };
      branchId: { toString(): string };
      status: string;
      receivedValueMinor: number;
      lines: Array<{
        variantId: { toString(): string };
        quantity: { toString(): string };
        receivedQuantity: { toString(): string };
        baseQuantity: { toString(): string };
        receivedBaseQuantity: { toString(): string };
        lineTotalMinor: number;
        receivedValueMinor: number;
        set(path: string, value: unknown): void;
      }>;
      set(path: string, value: unknown): void;
      markModified(path: string): void;
      save(options: { session: mongoose.ClientSession }): Promise<unknown>;
    },
    input: ReceivePurchaseInput,
    session: mongoose.ClientSession,
  ) {
    if (purchase.status === "cancelled" || purchase.status === "received") {
      throw new AppError(ErrorCode.CONFLICT, "This purchase cannot receive more goods");
    }
    const seen = new Set<string>();
    const receiptId = new mongoose.Types.ObjectId();
    const receiptLines = [];
    let totalMinor = 0;

    for (const line of input.lines) {
      if (seen.has(line.variantId)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "A receipt cannot repeat the same variant");
      }
      seen.add(line.variantId);
      const purchaseLine = purchase.lines.find((item) => item.variantId.toString() === line.variantId);
      if (!purchaseLine) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Receipt variant is not on this purchase");
      }
      const remaining = subtractQuantities(purchaseLine.quantity.toString(), purchaseLine.receivedQuantity.toString());
      if (compareQuantities(line.quantity, remaining) > 0) {
        throw new AppError(ErrorCode.CONFLICT, "Received quantity is greater than the remaining order");
      }
      const finalLine = compareQuantities(line.quantity, remaining) === 0;
      const baseQuantity = finalLine
        ? subtractQuantities(purchaseLine.baseQuantity.toString(), purchaseLine.receivedBaseQuantity.toString())
        : divideQuantities(
            multiplyQuantities(purchaseLine.baseQuantity.toString(), line.quantity),
            purchaseLine.quantity.toString(),
          );
      if (isZeroQuantity(baseQuantity)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Received quantity is too small to post stock");
      }
      const remainingValue = purchaseLine.lineTotalMinor - purchaseLine.receivedValueMinor;
      const valueMinor = finalLine
        ? remainingValue
        : Math.min(remainingValue, proportionalMinor(purchaseLine.lineTotalMinor, line.quantity, purchaseLine.quantity.toString()));
      const unitCostMinor = unitCostFromTotal(valueMinor, baseQuantity);
      await this.inventory.receiveStock({
        businessId,
        branchId: purchase.branchId.toString(),
        variantId: line.variantId,
        baseQuantity,
        unitCostMinor,
        actorId,
        sourceId: receiptId.toString(),
        session,
      });
      purchaseLine.set("receivedQuantity", addQuantities(purchaseLine.receivedQuantity.toString(), line.quantity));
      purchaseLine.set(
        "receivedBaseQuantity",
        addQuantities(purchaseLine.receivedBaseQuantity.toString(), baseQuantity),
      );
      purchaseLine.set("receivedValueMinor", purchaseLine.receivedValueMinor + valueMinor);
      totalMinor += valueMinor;
      receiptLines.push({
        variantId: line.variantId,
        quantity: line.quantity,
        baseQuantity,
        valueMinor,
        unitCostMinor,
      });
    }

    const receivedValueMinor = purchase.lines.reduce((sum, line) => sum + line.receivedValueMinor, 0);
    const fullyReceived = purchase.lines.every(
      (line) => compareQuantities(line.receivedQuantity.toString(), line.quantity.toString()) >= 0,
    );
    purchase.set("receivedValueMinor", receivedValueMinor);
    purchase.set("status", fullyReceived ? "received" : "partial");
    purchase.markModified("lines");
    await purchase.save({ session });

    const [receipt] = await GoodsReceiptModel.create(
      [
        {
          _id: receiptId,
          businessId,
          purchaseId: purchase._id.toString(),
          branchId: purchase.branchId.toString(),
          receivedBy: actorId,
          lines: receiptLines,
          totalMinor,
          ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        },
      ],
      { session },
    );
    if (!receipt) {
      throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create goods receipt");
    }
    await this.postLedger({
      businessId,
      supplierId: purchase.supplierId.toString(),
      type: "purchase_receipt",
      amountMinor: totalMinor,
      sourceType: "goods_receipt",
      sourceId: receipt._id.toString(),
      actorId,
      reason: "Goods receipt",
      session,
    });
    return { id: receipt._id.toString(), totalMinor };
  }

  private async priceLines(businessId: string, lines: CreatePurchaseInput["lines"]) {
    const seen = new Set<string>();
    const priced = [];
    for (const line of lines) {
      if (seen.has(line.variantId)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "A purchase cannot repeat the same variant");
      }
      seen.add(line.variantId);
      const converted = await this.toBaseQuantity(businessId, line.variantId, line.unitId, line.quantity);
      const grossMinor = totalCostMinor(line.quantity, line.unitCostMinor);
      if (line.discountMinor > grossMinor) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Discount cannot be greater than the line amount");
      }
      const taxableMinor = grossMinor - line.discountMinor;
      const taxMinor = taxMinorFromRate(taxableMinor, line.taxRateBps);
      priced.push({
        variantId: line.variantId,
        unitId: line.unitId,
        quantity: line.quantity,
        receivedQuantity: "0",
        baseQuantity: converted.baseQuantity,
        receivedBaseQuantity: "0",
        returnedBaseQuantity: "0",
        unitCostMinor: line.unitCostMinor,
        discountMinor: line.discountMinor,
        taxRateBps: line.taxRateBps,
        grossMinor,
        taxMinor,
        lineTotalMinor: taxableMinor + taxMinor,
        receivedValueMinor: 0,
      });
    }
    return priced;
  }

  private async toBaseQuantity(businessId: string, variantId: string, unitId: string, quantity: string) {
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
    const baseUnit = await UnitModel.findOne({ _id: product.baseUnitId, businessId });
    const unit = await UnitModel.findOne({ _id: unitId, businessId });
    if (!baseUnit || !unit) {
      throw new AppError(ErrorCode.NOT_FOUND, "Unit was not found");
    }
    this.assertPrecision(quantity, unit.precision);
    if (unit.dimension !== baseUnit.dimension) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Purchase unit must match the base unit dimension");
    }
    if (unitId === product.baseUnitId.toString()) {
      return { baseQuantity: quantity };
    }
    const conversion = await UnitConversionModel.findOne({
      businessId,
      $or: [
        { fromUnitId: unitId, toUnitId: product.baseUnitId },
        { fromUnitId: product.baseUnitId, toUnitId: unitId },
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
    this.assertPrecision(baseQuantity, baseUnit.precision);
    return { baseQuantity };
  }

  private async postLedger(input: {
    businessId: string;
    supplierId: string;
    type: "opening" | "purchase_receipt" | "payment" | "supplier_return" | "adjustment";
    amountMinor: number;
    sourceType: string;
    sourceId: string;
    actorId: string;
    reason?: string;
    session: mongoose.ClientSession;
    expectedBalance?: number;
  }) {
    const supplier = await SupplierModel.findOne({ _id: input.supplierId, businessId: input.businessId }).session(
      input.session,
    );
    if (!supplier) {
      throw new AppError(ErrorCode.NOT_FOUND, "Supplier was not found");
    }
    const current = input.expectedBalance ?? supplier.balanceMinor;
    const balanceAfterMinor = current + input.amountMinor;
    const updated = await SupplierModel.updateOne(
      { _id: supplier._id, balanceMinor: current },
      { $set: { balanceMinor: balanceAfterMinor } },
      { session: input.session },
    );
    if (updated.modifiedCount !== 1) {
      throw new AppError(ErrorCode.CONFLICT, "Supplier balance changed, try again");
    }
    await SupplierLedgerModel.create(
      [
        {
          businessId: input.businessId,
          supplierId: input.supplierId,
          type: input.type,
          amountMinor: input.amountMinor,
          balanceAfterMinor,
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          actorId: input.actorId,
          ...(input.reason ? { reason: input.reason } : {}),
        },
      ],
      { session: input.session },
    );
    return balanceAfterMinor;
  }

  private async requireSupplier(businessId: string, supplierId: string, session?: mongoose.ClientSession) {
    const query = SupplierModel.findOne({ _id: supplierId, businessId });
    const supplier = session ? await query.session(session) : await query;
    if (!supplier) {
      throw new AppError(ErrorCode.NOT_FOUND, "Supplier was not found");
    }
    return supplier;
  }

  private async requireActiveSupplier(businessId: string, supplierId: string, session: mongoose.ClientSession) {
    const supplier = await this.requireSupplier(businessId, supplierId, session);
    if (!supplier.active) {
      throw new AppError(ErrorCode.CONFLICT, "Supplier is inactive");
    }
    return supplier;
  }

  private async requireBranch(businessId: string, branchId: string, session: mongoose.ClientSession) {
    const branch = await BranchModel.findOne({ _id: branchId, businessId, status: "active" }).session(session);
    if (!branch) {
      throw new AppError(ErrorCode.NOT_FOUND, "Branch was not found");
    }
    return branch;
  }

  private async requirePurchase(businessId: string, purchaseId: string, allowedBranchIds: BranchScope) {
    const purchase = await PurchaseOrderModel.findOne({ _id: purchaseId, businessId });
    if (!purchase) {
      throw new AppError(ErrorCode.NOT_FOUND, "Purchase was not found");
    }
    this.assertBranch(allowedBranchIds, purchase.branchId.toString());
    return purchase;
  }

  private assertSamePurchase(
    existing: { supplierId: { toString(): string }; branchId: { toString(): string }; lines: Array<{ variantId: { toString(): string }; quantity: { toString(): string } }> },
    input: CreatePurchaseInput,
  ) {
    const same =
      existing.supplierId.toString() === input.supplierId &&
      existing.branchId.toString() === input.branchId &&
      existing.lines.length === input.lines.length &&
      input.lines.every((line, index) => {
        const stored = existing.lines[index];
        return stored?.variantId.toString() === line.variantId && stored.quantity.toString() === line.quantity;
      });
    if (!same) {
      throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
    }
  }

  private toPublicSupplier(supplier: {
    _id: { toString(): string };
    name: string;
    phone?: string | null;
    email?: string | null;
    address?: string | null;
    notes?: string | null;
    openingBalanceMinor: number;
    balanceMinor: number;
    active: boolean;
  }) {
    return {
      id: supplier._id.toString(),
      name: supplier.name,
      phone: supplier.phone ?? null,
      email: supplier.email ?? null,
      address: supplier.address ?? null,
      notes: supplier.notes ?? null,
      openingBalanceMinor: supplier.openingBalanceMinor,
      balanceMinor: supplier.balanceMinor,
      active: supplier.active,
    };
  }

  private toPublicPurchase(purchase: object) {
    const record = purchase as {
      _id: { toString(): string };
      supplierId: { toString(): string };
      branchId: { toString(): string };
      status: string;
      invoiceNumber?: string | null;
      invoiceDate?: Date | null;
      subtotalMinor: number;
      discountMinor: number;
      taxMinor: number;
      totalMinor: number;
      receivedValueMinor: number;
      paidMinor: number;
      returnedMinor: number;
      lines: Array<{
        variantId: { toString(): string };
        unitId: { toString(): string };
        quantity: { toString(): string };
        receivedQuantity: { toString(): string };
        baseQuantity: { toString(): string };
        unitCostMinor: number;
        discountMinor: number;
        taxRateBps: number;
        grossMinor: number;
        taxMinor: number;
        lineTotalMinor: number;
        receivedValueMinor: number;
      }>;
    };
    return {
      id: record._id.toString(),
      supplierId: record.supplierId.toString(),
      branchId: record.branchId.toString(),
      status: record.status,
      invoiceNumber: record.invoiceNumber ?? null,
      invoiceDate: record.invoiceDate ? record.invoiceDate.toISOString().slice(0, 10) : null,
      subtotalMinor: record.subtotalMinor,
      discountMinor: record.discountMinor,
      taxMinor: record.taxMinor,
      totalMinor: record.totalMinor,
      receivedValueMinor: record.receivedValueMinor,
      paidMinor: record.paidMinor,
      returnedMinor: record.returnedMinor,
      outstandingMinor: record.receivedValueMinor - record.paidMinor - record.returnedMinor,
      lines: record.lines.map((line) => ({
        variantId: line.variantId.toString(),
        unitId: line.unitId.toString(),
        quantity: line.quantity.toString(),
        receivedQuantity: line.receivedQuantity.toString(),
        baseQuantity: line.baseQuantity.toString(),
        unitCostMinor: line.unitCostMinor,
        discountMinor: line.discountMinor,
        taxRateBps: line.taxRateBps,
        grossMinor: line.grossMinor,
        taxMinor: line.taxMinor,
        lineTotalMinor: line.lineTotalMinor,
        receivedValueMinor: line.receivedValueMinor,
      })),
    };
  }

  private assertBranch(allowedBranchIds: BranchScope, branchId: string) {
    if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(branchId)) {
      throw new AppError(ErrorCode.BRANCH_FORBIDDEN, "You do not have access to this branch");
    }
  }

  private branchQuery(allowedBranchIds: BranchScope) {
    if (allowedBranchIds.length > 0) return { branchId: { $in: allowedBranchIds } };
    return {};
  }

  private assertPrecision(value: string, precision: number) {
    const fraction = value.split(".")[1] ?? "";
    if (fraction.length > precision) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, `Quantity exceeds unit precision of ${precision}`);
    }
  }
}

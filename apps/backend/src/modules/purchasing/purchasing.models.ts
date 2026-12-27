import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const quantity = { type: String, required: true };

const supplierSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    address: { type: String, trim: true },
    notes: { type: String, trim: true },
    openingBalanceMinor: { type: Number, required: true, default: 0 },
    balanceMinor: { type: Number, required: true, default: 0 },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true },
);
supplierSchema.index({ businessId: 1, name: 1 });

const supplierLedgerSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
    type: {
      type: String,
      required: true,
      enum: ["opening", "purchase_receipt", "payment", "supplier_return", "adjustment"],
    },
    amountMinor: { type: Number, required: true },
    balanceAfterMinor: { type: Number, required: true },
    sourceType: { type: String, required: true },
    sourceId: { type: String, required: true },
    reason: { type: String, trim: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);
supplierLedgerSchema.index({ businessId: 1, supplierId: 1, createdAt: 1 });

const purchaseLineSchema = new Schema(
  {
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    unitId: { type: Schema.Types.ObjectId, ref: "Unit", required: true },
    quantity: quantity,
    receivedQuantity: quantity,
    baseQuantity: quantity,
    receivedBaseQuantity: quantity,
    returnedBaseQuantity: quantity,
    unitCostMinor: { type: Number, required: true, min: 0 },
    discountMinor: { type: Number, required: true, min: 0 },
    taxRateBps: { type: Number, required: true, min: 0 },
    grossMinor: { type: Number, required: true, min: 0 },
    taxMinor: { type: Number, required: true, min: 0 },
    lineTotalMinor: { type: Number, required: true, min: 0 },
    receivedValueMinor: { type: Number, required: true, min: 0, default: 0 },
  },
  { _id: false },
);

const purchaseSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    status: {
      type: String,
      required: true,
      enum: ["open", "partial", "received", "cancelled"],
      default: "open",
    },
    invoiceNumber: { type: String, trim: true },
    invoiceDate: { type: Date },
    subtotalMinor: { type: Number, required: true, min: 0 },
    discountMinor: { type: Number, required: true, min: 0 },
    taxMinor: { type: Number, required: true, min: 0 },
    totalMinor: { type: Number, required: true, min: 0 },
    receivedValueMinor: { type: Number, required: true, min: 0, default: 0 },
    paidMinor: { type: Number, required: true, min: 0, default: 0 },
    returnedMinor: { type: Number, required: true, min: 0, default: 0 },
    lines: { type: [purchaseLineSchema], required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: true },
);
purchaseSchema.index({ businessId: 1, supplierId: 1, status: 1, createdAt: -1 });
purchaseSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const receiptLineSchema = new Schema(
  {
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    quantity: quantity,
    baseQuantity: quantity,
    valueMinor: { type: Number, required: true, min: 0 },
    unitCostMinor: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const receiptSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    purchaseId: { type: Schema.Types.ObjectId, ref: "PurchaseOrder", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    receivedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    lines: { type: [receiptLineSchema], required: true },
    totalMinor: { type: Number, required: true, min: 0 },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: true },
);
receiptSchema.index({ businessId: 1, branchId: 1, createdAt: -1 });
receiptSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const paymentSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
    purchaseId: { type: Schema.Types.ObjectId, ref: "PurchaseOrder" },
    amountMinor: { type: Number, required: true, min: 1 },
    method: { type: String, required: true, enum: ["cash", "bank", "other"] },
    note: { type: String, trim: true },
    paidBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: true },
);
paymentSchema.index({ businessId: 1, supplierId: 1, createdAt: -1 });
paymentSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const returnLineSchema = new Schema(
  {
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    unitId: { type: Schema.Types.ObjectId, ref: "Unit", required: true },
    quantity: quantity,
    baseQuantity: quantity,
    unitCostMinor: { type: Number, required: true, min: 0 },
    valueMinor: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const supplierReturnSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    supplierId: { type: Schema.Types.ObjectId, ref: "Supplier", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    purchaseId: { type: Schema.Types.ObjectId, ref: "PurchaseOrder" },
    reason: { type: String, required: true, trim: true },
    lines: { type: [returnLineSchema], required: true },
    totalMinor: { type: Number, required: true, min: 0 },
    returnedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: true },
);
supplierReturnSchema.index({ businessId: 1, supplierId: 1, createdAt: -1 });
supplierReturnSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

export type SupplierDocument = InferSchemaType<typeof supplierSchema> & { _id: Types.ObjectId };
export const SupplierModel = model("Supplier", supplierSchema);
export const SupplierLedgerModel = model("SupplierLedger", supplierLedgerSchema);
export const PurchaseOrderModel = model("PurchaseOrder", purchaseSchema);
export const GoodsReceiptModel = model("GoodsReceipt", receiptSchema);
export const PurchasePaymentModel = model("PurchasePayment", paymentSchema);
export const SupplierReturnModel = model("SupplierReturn", supplierReturnSchema);

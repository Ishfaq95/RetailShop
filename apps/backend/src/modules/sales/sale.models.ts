import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const saleLineSchema = new Schema(
  {
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true },
    sku: { type: String, required: true },
    unitId: { type: Schema.Types.ObjectId, ref: "Unit", required: true },
    quantity: { type: String, required: true },
    baseQuantity: { type: String, required: true },
    returnedQuantity: { type: String, required: true, default: "0" },
    unitPriceMinor: { type: Number, required: true, min: 0 },
    discountMinor: { type: Number, required: true, min: 0 },
    taxRateBps: { type: Number, required: true, min: 0 },
    grossMinor: { type: Number, required: true, min: 0 },
    taxMinor: { type: Number, required: true, min: 0 },
    lineTotalMinor: { type: Number, required: true, min: 0 },
    unitCostMinor: { type: Number, required: true, min: 0 },
    cogsMinor: { type: Number, required: true, min: 0 },
    trackInventory: { type: Boolean, required: true },
  },
  { _id: true },
);

const salePaymentSchema = new Schema(
  {
    method: { type: String, required: true, enum: ["cash", "bank", "card", "wallet", "other"] },
    amountMinor: { type: Number, required: true, min: 1 },
  },
  { _id: false },
);

const saleSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    cashierId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "CustomerProfile" },
    receiptNumber: { type: String, required: true },
    source: { type: String, required: true, enum: ["pos"], default: "pos" },
    status: { type: String, required: true, enum: ["completed", "cancelled"], default: "completed" },
    paymentStatus: {
      type: String,
      required: true,
      enum: ["unpaid", "partially_paid", "paid", "refunded"],
    },
    fulfilmentStatus: { type: String, required: true, enum: ["fulfilled"], default: "fulfilled" },
    lines: { type: [saleLineSchema], required: true },
    payments: { type: [salePaymentSchema], default: [] },
    subtotalMinor: { type: Number, required: true, min: 0 },
    discountMinor: { type: Number, required: true, min: 0 },
    taxMinor: { type: Number, required: true, min: 0 },
    totalMinor: { type: Number, required: true, min: 0 },
    paidMinor: { type: Number, required: true, min: 0 },
    creditMinor: { type: Number, required: true, min: 0 },
    creditRemainingMinor: { type: Number, required: true, min: 0 },
    cogsMinor: { type: Number, required: true, min: 0 },
    returnedMinor: { type: Number, required: true, default: 0, min: 0 },
    refundedMinor: { type: Number, required: true, default: 0, min: 0 },
    note: { type: String, trim: true },
    cancelReason: { type: String, trim: true },
    idempotencyKey: { type: String, trim: true },
    requestHash: { type: String, trim: true },
  },
  { timestamps: true },
);
saleSchema.index({ businessId: 1, receiptNumber: 1 }, { unique: true });
saleSchema.index({ businessId: 1, createdAt: -1 });
saleSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const saleReturnLineSchema = new Schema(
  {
    saleLineId: { type: Schema.Types.ObjectId, required: true },
    variantId: { type: Schema.Types.ObjectId, required: true },
    quantity: { type: String, required: true },
    baseQuantity: { type: String, required: true },
    disposition: { type: String, required: true, enum: ["restock", "damage"] },
    amountMinor: { type: Number, required: true, min: 0 },
    unitCostMinor: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const saleReturnSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    saleId: { type: Schema.Types.ObjectId, ref: "Sale", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, required: true, trim: true },
    lines: { type: [saleReturnLineSchema], required: true },
    refunds: { type: [salePaymentSchema], default: [] },
    totalMinor: { type: Number, required: true, min: 0 },
    receivableReducedMinor: { type: Number, required: true, min: 0 },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: true },
);
saleReturnSchema.index({ businessId: 1, saleId: 1, createdAt: 1 });
saleReturnSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const counterSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    name: { type: String, required: true },
    value: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);
counterSchema.index({ businessId: 1, name: 1 }, { unique: true });

export type SaleDocument = InferSchemaType<typeof saleSchema> & { _id: Types.ObjectId };
export const SaleModel = model("Sale", saleSchema);
export const SaleReturnModel = model("SaleReturn", saleReturnSchema);
export const CounterModel = model("Counter", counterSchema);

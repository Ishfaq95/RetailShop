import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const quantity = { type: String, required: true };

const balanceSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    onHand: quantity,
    reserved: quantity,
    available: quantity,
    avgCostMinor: { type: Number, required: true, min: 0, default: 0 },
    version: { type: Number, required: true, default: 0 },
  },
  { timestamps: true },
);
balanceSchema.index({ businessId: 1, branchId: 1, variantId: 1 }, { unique: true });
balanceSchema.index({ businessId: 1, branchId: 1, available: 1 });

const movementSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    type: {
      type: String,
      required: true,
      enum: [
        "opening",
        "purchase_receipt",
        "sale_fulfilment",
        "customer_return",
        "supplier_return",
        "damage",
        "loss",
        "adjustment",
        "transfer_out",
        "transfer_in",
        "reservation_hold",
        "reservation_release",
        "reversal",
      ],
    },
    quantity: quantity,
    onHandBefore: quantity,
    onHandAfter: quantity,
    reservedBefore: quantity,
    reservedAfter: quantity,
    unitCostMinor: { type: Number, min: 0 },
    totalCostMinor: { type: Number },
    sourceType: { type: String, required: true },
    sourceId: { type: String, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reason: { type: String, trim: true },
  },
  { timestamps: true },
);
movementSchema.index({ businessId: 1, branchId: 1, variantId: 1, createdAt: -1 });
movementSchema.index({ businessId: 1, sourceType: 1, sourceId: 1 });

const reservationSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    quantity: quantity,
    consumedQuantity: quantity,
    releasedQuantity: quantity,
    status: { type: String, enum: ["active", "consumed", "released", "expired"], required: true },
    autoExpire: { type: Boolean, required: true, default: true },
    expiresAt: { type: Date },
    idempotencyKey: { type: String, trim: true },
    sourceType: { type: String, required: true, default: "manual" },
    orderId: { type: Schema.Types.ObjectId, ref: "CustomerOrder" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);
reservationSchema.index({ status: 1, expiresAt: 1 });
reservationSchema.index({ businessId: 1, branchId: 1, createdAt: -1 });
reservationSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const countLineSchema = new Schema(
  {
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    systemQuantity: quantity,
    countedQuantity: quantity,
    variance: quantity,
  },
  { _id: false },
);

const countSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    status: { type: String, enum: ["posted"], required: true, default: "posted" },
    countedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    lines: { type: [countLineSchema], required: true },
  },
  { timestamps: true },
);

const transferLineSchema = new Schema(
  {
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    quantity: quantity,
    unitCostMinor: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const transferSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    fromBranchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    toBranchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    status: { type: String, enum: ["completed"], required: true, default: "completed" },
    lines: { type: [transferLineSchema], required: true },
  },
  { timestamps: true },
);

export type StockBalanceDocument = InferSchemaType<typeof balanceSchema> & { _id: Types.ObjectId };
export const StockBalanceModel = model("StockBalance", balanceSchema);
export const StockMovementModel = model("StockMovement", movementSchema);
export const StockReservationModel = model("StockReservation", reservationSchema);
export const StockCountModel = model("StockCount", countSchema);
export const StockTransferModel = model("StockTransfer", transferSchema);

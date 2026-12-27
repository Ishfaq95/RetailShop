import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const cartLineSchema = new Schema(
  {
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    quantity: { type: String, required: true },
    unitId: { type: Schema.Types.ObjectId, ref: "Unit" },
  },
  { _id: false },
);

const cartSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch" },
    lines: { type: [cartLineSchema], default: [] },
  },
  { timestamps: true },
);
cartSchema.index({ userId: 1, businessId: 1 }, { unique: true });

const orderLineSchema = new Schema(
  {
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    name: { type: String, required: true },
    sku: { type: String, required: true },
    unitId: { type: Schema.Types.ObjectId, ref: "Unit", required: true },
    quantity: { type: String, required: true },
    baseQuantity: { type: String, required: true },
    reservedQuantity: { type: String, required: true },
    fulfilledQuantity: { type: String, required: true, default: "0" },
    cancelledQuantity: { type: String, required: true, default: "0" },
    unitPriceMinor: { type: Number, required: true, min: 0 },
    discountMinor: { type: Number, required: true, default: 0, min: 0 },
    taxRateBps: { type: Number, required: true, min: 0 },
    taxMinor: { type: Number, required: true, min: 0 },
    lineTotalMinor: { type: Number, required: true, min: 0 },
    postedMinor: { type: Number, required: true, default: 0, min: 0 },
    cogsMinor: { type: Number, required: true, default: 0, min: 0 },
    reservationId: { type: Schema.Types.ObjectId, ref: "StockReservation" },
    trackInventory: { type: Boolean, required: true },
  },
  { _id: true },
);

const orderSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "CustomerProfile", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    orderNumber: { type: String, required: true },
    status: {
      type: String,
      required: true,
      enum: ["pending", "confirmed", "processing", "ready", "out_for_delivery", "partially_fulfilled", "completed", "cancelled", "rejected", "expired"],
      default: "pending",
    },
    paymentStatus: {
      type: String,
      required: true,
      enum: ["unpaid", "pending", "partially_paid", "paid", "failed", "refunded", "partially_refunded"],
      default: "unpaid",
    },
    fulfilmentType: { type: String, required: true, enum: ["pickup", "delivery"] },
    paymentIntent: { type: String, required: true, enum: ["cod", "pay_at_shop", "jazzcash", "easypaisa"] },
    deliveryAddress: { type: String, trim: true },
    deliveryContactName: { type: String, trim: true },
    deliveryContactPhone: { type: String, trim: true },
    deliveryFeeMinor: { type: Number, required: true, default: 0, min: 0 },
    deliveryFeePostedMinor: { type: Number, required: true, default: 0, min: 0 },
    note: { type: String, trim: true },
    lines: { type: [orderLineSchema], required: true },
    subtotalMinor: { type: Number, required: true, min: 0 },
    taxMinor: { type: Number, required: true, min: 0 },
    totalMinor: { type: Number, required: true, min: 0 },
    postedMinor: { type: Number, required: true, default: 0, min: 0 },
    paidMinor: { type: Number, required: true, default: 0, min: 0 },
    refundedMinor: { type: Number, required: true, default: 0, min: 0 },
    cogsMinor: { type: Number, required: true, default: 0, min: 0 },
    expiresAt: { type: Date },
    idempotencyKey: { type: String, trim: true },
    requestHash: { type: String, trim: true },
    statusHistory: {
      type: [
        {
          from: { type: String, required: true },
          to: { type: String, required: true },
          actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
          reason: { type: String, trim: true },
          createdAt: { type: Date, required: true, default: Date.now },
        },
      ],
      default: [],
    },
  },
  { timestamps: true },
);
orderSchema.index({ businessId: 1, status: 1, createdAt: -1 });
orderSchema.index({ businessId: 1, orderNumber: 1 }, { unique: true });
orderSchema.index({ userId: 1, createdAt: -1 });
orderSchema.index(
  { userId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const fulfilmentSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "CustomerOrder", required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    lines: {
      type: [
        {
          lineId: { type: Schema.Types.ObjectId, required: true },
          quantity: { type: String, required: true },
          postedMinor: { type: Number, required: true, min: 0 },
        },
      ],
      required: true,
    },
    postedMinor: { type: Number, required: true, min: 0 },
    cogsMinor: { type: Number, required: true, min: 0 },
    idempotencyKey: { type: String, trim: true },
    requestHash: { type: String, trim: true },
  },
  { timestamps: true },
);
fulfilmentSchema.index({ businessId: 1, orderId: 1, createdAt: -1 });
fulfilmentSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

export const CartModel = model("Cart", cartSchema);
export const CustomerOrderModel = model("CustomerOrder", orderSchema);
export const OrderFulfilmentModel = model("OrderFulfilment", fulfilmentSchema);
export type CustomerOrderDocument = InferSchemaType<typeof orderSchema> & { _id: Types.ObjectId };

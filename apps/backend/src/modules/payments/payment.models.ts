import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const paymentSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    customerId: { type: Schema.Types.ObjectId, ref: "CustomerProfile", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "CustomerOrder" },
    saleId: { type: Schema.Types.ObjectId, ref: "Sale" },
    method: { type: String, required: true, enum: ["cash", "bank", "card", "wallet", "other", "gateway"] },
    provider: { type: String, trim: true },
    amountMinor: { type: Number, required: true, min: 1 },
    refundedMinor: { type: Number, required: true, default: 0, min: 0 },
    status: {
      type: String,
      required: true,
      enum: ["pending", "paid", "failed", "reversed", "refunded", "partially_refunded"],
      default: "pending",
    },
    reference: { type: String, trim: true },
    note: { type: String, trim: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    confirmedAt: { type: Date },
    idempotencyKey: { type: String, trim: true },
    requestHash: { type: String, trim: true },
    checkoutToken: { type: String, trim: true },
  },
  { timestamps: true },
);
paymentSchema.index({ businessId: 1, createdAt: -1 });
paymentSchema.index({ checkoutToken: 1 }, { unique: true, partialFilterExpression: { checkoutToken: { $type: "string" } } });
paymentSchema.index({ businessId: 1, orderId: 1, createdAt: -1 });
paymentSchema.index({ businessId: 1, saleId: 1, createdAt: -1 });
paymentSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const refundSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    paymentId: { type: Schema.Types.ObjectId, ref: "Payment", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "CustomerProfile", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "CustomerOrder" },
    saleId: { type: Schema.Types.ObjectId, ref: "Sale" },
    method: { type: String, required: true, enum: ["cash", "bank", "card", "wallet", "other"] },
    amountMinor: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    idempotencyKey: { type: String, trim: true },
    requestHash: { type: String, trim: true },
  },
  { timestamps: true },
);
refundSchema.index({ businessId: 1, paymentId: 1, createdAt: -1 });
refundSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const webhookEventSchema = new Schema(
  {
    provider: { type: String, required: true },
    providerEventId: { type: String, required: true },
    payloadHash: { type: String, required: true },
    status: { type: String, required: true, enum: ["processed", "ignored", "failed"], default: "processed" },
    paymentId: { type: Schema.Types.ObjectId, ref: "Payment" },
  },
  { timestamps: true },
);
webhookEventSchema.index({ provider: 1, providerEventId: 1 }, { unique: true });

export const PaymentModel = model("Payment", paymentSchema);
export const RefundModel = model("Refund", refundSchema);
export const PaymentWebhookEventModel = model("PaymentWebhookEvent", webhookEventSchema);
export type PaymentDocument = InferSchemaType<typeof paymentSchema> & { _id: Types.ObjectId };

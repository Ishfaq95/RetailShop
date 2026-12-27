import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const customerSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: "User" },
    name: { type: String, required: true, trim: true },
    phone: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    notes: { type: String, trim: true },
    receivableMinor: { type: Number, required: true, default: 0, min: 0 },
    walletMinor: { type: Number, required: true, default: 0, min: 0 },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true },
);
customerSchema.index({ businessId: 1, name: 1 });
customerSchema.index(
  { businessId: 1, userId: 1 },
  { unique: true, partialFilterExpression: { userId: { $type: "objectId" } } },
);
customerSchema.index(
  { businessId: 1, phone: 1 },
  { unique: true, partialFilterExpression: { phone: { $type: "string" } } },
);
customerSchema.index(
  { businessId: 1, email: 1 },
  { unique: true, partialFilterExpression: { email: { $type: "string" } } },
);

const receivableLedgerSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "CustomerProfile", required: true },
    type: { type: String, required: true, enum: ["opening", "charge", "payment", "adjustment", "sale", "return"] },
    amountMinor: { type: Number, required: true },
    balanceAfterMinor: { type: Number, required: true, min: 0 },
    method: { type: String, enum: ["cash", "bank", "card", "wallet", "other"] },
    sourceType: { type: String, required: true },
    sourceId: { type: String, required: true },
    reason: { type: String, trim: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: true },
);
receivableLedgerSchema.index({ businessId: 1, customerId: 1, createdAt: 1 });
receivableLedgerSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const walletLedgerSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    customerId: { type: Schema.Types.ObjectId, ref: "CustomerProfile", required: true },
    type: { type: String, required: true, enum: ["top_up", "spend", "refund_in", "adjustment"] },
    amountMinor: { type: Number, required: true },
    balanceAfterMinor: { type: Number, required: true, min: 0 },
    method: { type: String, enum: ["cash", "bank", "card", "wallet", "other"] },
    sourceType: { type: String, required: true },
    sourceId: { type: String, required: true },
    reason: { type: String, trim: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    idempotencyKey: { type: String, trim: true },
  },
  { timestamps: true },
);
walletLedgerSchema.index({ businessId: 1, customerId: 1, createdAt: 1 });
walletLedgerSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

export type CustomerDocument = InferSchemaType<typeof customerSchema> & { _id: Types.ObjectId };
export const CustomerProfileModel = model("CustomerProfile", customerSchema);
export const CustomerLedgerModel = model("CustomerLedger", receivableLedgerSchema);
export const WalletLedgerModel = model("WalletLedger", walletLedgerSchema);

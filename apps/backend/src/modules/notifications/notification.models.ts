import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const outboxEventSchema = new Schema(
  {
    eventId: { type: String, required: true },
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    type: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, required: true },
    status: { type: String, enum: ["pending", "published", "failed"], default: "pending", required: true },
    attempts: { type: Number, default: 0, required: true },
    availableAt: { type: Date, default: Date.now, required: true },
    lastError: { type: String },
  },
  { timestamps: true },
);
outboxEventSchema.index({ eventId: 1 }, { unique: true });
outboxEventSchema.index({ status: 1, availableAt: 1 });

const notificationSchema = new Schema(
  {
    eventId: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    businessId: { type: Schema.Types.ObjectId, ref: "Business" },
    channel: { type: String, enum: ["in_app", "push"], required: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    body: { type: String, required: true },
    deepLink: { type: String },
    payload: { type: Schema.Types.Mixed, default: {} },
    readAt: { type: Date },
    deliveryStatus: {
      type: String,
      enum: ["pending", "delivered", "failed", "skipped"],
      default: "pending",
      required: true,
    },
    attempts: { type: Number, default: 0, required: true },
    lastError: { type: String },
  },
  { timestamps: true },
);
notificationSchema.index({ eventId: 1, userId: 1, channel: 1 }, { unique: true });
notificationSchema.index({ userId: 1, createdAt: -1 });

const deviceTokenSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    token: { type: String, required: true },
    platform: { type: String, enum: ["android", "ios", "web"], required: true },
    lastSeenAt: { type: Date, default: Date.now, required: true },
  },
  { timestamps: true },
);
deviceTokenSchema.index({ token: 1 }, { unique: true });
deviceTokenSchema.index({ userId: 1 });

const notificationPreferenceSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    businessId: { type: Schema.Types.ObjectId, ref: "Business", default: null },
    inApp: { type: Boolean, default: true, required: true },
    push: { type: Boolean, default: true, required: true },
  },
  { timestamps: true },
);
notificationPreferenceSchema.index({ userId: 1, businessId: 1 }, { unique: true });

export type OutboxEventDocument = InferSchemaType<typeof outboxEventSchema> & { _id: Types.ObjectId };
export type NotificationDocument = InferSchemaType<typeof notificationSchema> & { _id: Types.ObjectId };
export const OutboxEventModel = model("OutboxEvent", outboxEventSchema);
export const NotificationModel = model("Notification", notificationSchema);
export const DeviceTokenModel = model("DeviceToken", deviceTokenSchema);
export const NotificationPreferenceModel = model("NotificationPreference", notificationPreferenceSchema);

import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const deliverySchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    orderId: { type: Schema.Types.ObjectId, ref: "CustomerOrder", required: true },
    type: { type: String, required: true, enum: ["pickup", "delivery"] },
    method: { type: String, required: true, enum: ["pickup", "staff", "courier"], default: "pickup" },
    status: {
      type: String,
      required: true,
      enum: [
        "pending",
        "assigned",
        "ready",
        "out_for_delivery",
        "partially_completed",
        "completed",
        "failed",
        "returned",
        "cancelled",
      ],
      default: "pending",
    },
    assignedMembershipId: { type: Schema.Types.ObjectId, ref: "Membership" },
    assignedUserId: { type: Schema.Types.ObjectId, ref: "User" },
    courierName: { type: String, trim: true },
    courierPhone: { type: String, trim: true },
    courierReference: { type: String, trim: true },
    deliveryAddress: { type: String, trim: true },
    contactName: { type: String, trim: true },
    contactPhone: { type: String, trim: true },
    feeMinor: { type: Number, required: true, default: 0, min: 0 },
    proofNote: { type: String, trim: true },
    proofFileId: { type: Schema.Types.ObjectId, ref: "StoredFile" },
    failReason: { type: String, trim: true },
    returnReason: { type: String, trim: true },
    completedAt: { type: Date },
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

deliverySchema.index({ businessId: 1, status: 1, createdAt: -1 });
deliverySchema.index({ businessId: 1, orderId: 1 }, { unique: true });
deliverySchema.index({ businessId: 1, assignedMembershipId: 1, status: 1 });

export const DeliveryModel = model("Delivery", deliverySchema);
export type DeliveryDocument = InferSchemaType<typeof deliverySchema> & { _id: Types.ObjectId };

import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const staffInviteSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    membershipId: { type: Schema.Types.ObjectId, ref: "Membership", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    tokenHash: { type: String, required: true, unique: true },
    expiresAt: { type: Date, required: true },
    acceptedAt: { type: Date },
    mustSetPassword: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export type StaffInviteDocument = InferSchemaType<typeof staffInviteSchema> & { _id: Types.ObjectId };
export const StaffInviteModel = model("StaffInvite", staffInviteSchema);

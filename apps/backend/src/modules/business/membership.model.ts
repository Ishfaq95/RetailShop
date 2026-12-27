import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const membershipSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    roleIds: [{ type: Schema.Types.ObjectId, ref: "Role", required: true }],
    branchIds: [{ type: Schema.Types.ObjectId, ref: "Branch" }],
    status: { type: String, enum: ["invited", "active", "disabled"], default: "active", required: true },
  },
  { timestamps: true },
);

membershipSchema.index({ userId: 1, businessId: 1 }, { unique: true });
membershipSchema.index({ businessId: 1, status: 1 });

export type MembershipDocument = InferSchemaType<typeof membershipSchema> & { _id: Types.ObjectId };
export const MembershipModel = model("Membership", membershipSchema);

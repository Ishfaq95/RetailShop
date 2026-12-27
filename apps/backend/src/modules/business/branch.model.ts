import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const branchSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true },
    address: { type: String, trim: true },
    status: { type: String, enum: ["active", "inactive"], default: "active", required: true },
  },
  { timestamps: true },
);

branchSchema.index({ businessId: 1, code: 1 }, { unique: true });
branchSchema.index({ businessId: 1, status: 1 });

export type BranchDocument = InferSchemaType<typeof branchSchema> & { _id: Types.ObjectId };
export const BranchModel = model("Branch", branchSchema);

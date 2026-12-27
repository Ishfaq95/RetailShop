import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const roleSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    name: { type: String, required: true, trim: true },
    permissionKeys: [{ type: String, required: true }],
    isSystem: { type: Boolean, default: true },
  },
  { timestamps: true },
);

roleSchema.index({ businessId: 1, name: 1 }, { unique: true });

export type RoleDocument = InferSchemaType<typeof roleSchema> & { _id: Types.ObjectId };
export const RoleModel = model("Role", roleSchema);

import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const fileSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    ownerType: { type: String, enum: ["product", "purchase", "delivery", "payment", "expense"], required: true },
    ownerId: { type: Schema.Types.ObjectId, required: true, index: true },
    storageKey: { type: String, required: true, unique: true },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    checksum: { type: String, required: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export type FileDocument = InferSchemaType<typeof fileSchema> & { _id: Types.ObjectId };
export const FileModel = model("StoredFile", fileSchema);

import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const businessSchema = new Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    status: {
      type: String,
      enum: ["trial", "active", "past_due", "suspended", "cancelled"],
      default: "active",
      required: true,
    },
    settings: {
      currency: { type: String, default: "PKR" },
      timezone: { type: String, default: "Asia/Karachi" },
      reservationMinutes: { type: Number, default: 30 },
      stockVisibility: {
        type: String,
        enum: ["exact", "in_stock_out", "availability"],
        default: "availability",
      },
      allowNegativeStock: { type: Boolean, default: false },
      taxRateBps: { type: Number, default: 0, min: 0, max: 10_000 },
      delivery: {
        pickupEnabled: { type: Boolean, default: true },
        deliveryEnabled: { type: Boolean, default: true },
        feeMinor: { type: Number, default: 0, min: 0 },
        freeAboveMinor: { type: Number, default: null, min: 0 },
      },
    },
  },
  { timestamps: true },
);

export type BusinessDocument = InferSchemaType<typeof businessSchema> & { _id: Types.ObjectId };
export const BusinessModel = model("Business", businessSchema);

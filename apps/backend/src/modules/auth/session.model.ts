import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const sessionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    refreshTokenHash: { type: String, required: true, unique: true },
    deviceInfo: { type: String },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date },
    replacedBySessionId: { type: Schema.Types.ObjectId, ref: "Session" },
    activeBusinessId: { type: Schema.Types.ObjectId, ref: "Business" },
  },
  { timestamps: true },
);

sessionSchema.index({ userId: 1, revokedAt: 1, expiresAt: 1 });

export type SessionDocument = InferSchemaType<typeof sessionSchema> & { _id: Types.ObjectId };
export const SessionModel = model("Session", sessionSchema);

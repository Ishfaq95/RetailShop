import { Schema, model } from "mongoose";

const auditLogSchema = new Schema(
  {
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    businessId: { type: Schema.Types.ObjectId, ref: "Business" },
    action: { type: String, required: true },
    entityType: { type: String, required: true },
    entityId: { type: String, required: true },
    summary: { type: String, required: true },
    requestId: { type: String },
  },
  { timestamps: true },
);

auditLogSchema.index({ businessId: 1, createdAt: -1 });

export const AuditLogModel = model("AuditLog", auditLogSchema);

import { Schema, model, type InferSchemaType, type Types } from "mongoose";

const accountSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    code: { type: String, required: true, trim: true },
    name: { type: String, required: true, trim: true },
    type: { type: String, required: true, enum: ["asset", "liability", "equity", "income", "expense"] },
    isSystem: { type: Boolean, required: true, default: true },
  },
  { timestamps: true },
);
accountSchema.index({ businessId: 1, code: 1 }, { unique: true });

const journalLineSchema = new Schema(
  {
    accountId: { type: Schema.Types.ObjectId, ref: "Account", required: true },
    accountCode: { type: String, required: true },
    debitMinor: { type: Number, required: true, min: 0 },
    creditMinor: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const journalEntrySchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    memo: { type: String, required: true, trim: true },
    sourceType: { type: String, required: true },
    sourceId: { type: String, required: true },
    eventKey: { type: String, required: true },
    lines: { type: [journalLineSchema], required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    reversalOfId: { type: Schema.Types.ObjectId, ref: "JournalEntry" },
    reversedById: { type: Schema.Types.ObjectId, ref: "JournalEntry" },
    postedAt: { type: Date, required: true, default: Date.now },
  },
  { timestamps: true },
);
journalEntrySchema.index({ businessId: 1, postedAt: -1 });
journalEntrySchema.index({ businessId: 1, sourceType: 1, sourceId: 1, eventKey: 1 }, { unique: true });

const expenseCategorySchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    name: { type: String, required: true, trim: true },
  },
  { timestamps: true },
);
expenseCategorySchema.index({ businessId: 1, name: 1 }, { unique: true });

const expenseSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    categoryId: { type: Schema.Types.ObjectId, ref: "ExpenseCategory", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    amountMinor: { type: Number, required: true, min: 1 },
    paymentAccount: { type: String, required: true, enum: ["cash", "bank"] },
    incurredOn: { type: String, required: true },
    note: { type: String, trim: true },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    journalId: { type: Schema.Types.ObjectId, ref: "JournalEntry" },
    idempotencyKey: { type: String, trim: true },
    requestHash: { type: String, trim: true },
  },
  { timestamps: true },
);
expenseSchema.index({ businessId: 1, incurredOn: -1 });
expenseSchema.index(
  { businessId: 1, idempotencyKey: 1 },
  { unique: true, partialFilterExpression: { idempotencyKey: { $type: "string" } } },
);

const cashSessionSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    openedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    closedBy: { type: Schema.Types.ObjectId, ref: "User" },
    status: { type: String, required: true, enum: ["open", "closed"], default: "open" },
    openingFloatMinor: { type: Number, required: true, min: 0 },
    expectedCashMinor: { type: Number, min: 0 },
    countedCashMinor: { type: Number, min: 0 },
    varianceMinor: { type: Number },
    note: { type: String, trim: true },
    openedAt: { type: Date, required: true, default: Date.now },
    closedAt: { type: Date },
  },
  { timestamps: true },
);
cashSessionSchema.index(
  { businessId: 1, branchId: 1 },
  { unique: true, partialFilterExpression: { status: "open" } },
);

const cashMovementSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    sessionId: { type: Schema.Types.ObjectId, ref: "CashSession", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    direction: { type: String, required: true, enum: ["in", "out"] },
    amountMinor: { type: Number, required: true, min: 1 },
    reason: { type: String, required: true, trim: true },
    sourceType: { type: String, required: true },
    sourceId: { type: String, required: true },
    actorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);
cashMovementSchema.index({ businessId: 1, sessionId: 1, createdAt: 1 });
cashMovementSchema.index({ businessId: 1, sourceType: 1, sourceId: 1 }, { unique: true });

export const AccountModel = model("Account", accountSchema);
export const JournalEntryModel = model("JournalEntry", journalEntrySchema);
export const ExpenseCategoryModel = model("ExpenseCategory", expenseCategorySchema);
export const ExpenseModel = model("Expense", expenseSchema);
export const CashSessionModel = model("CashSession", cashSessionSchema);
export const CashMovementModel = model("CashMovement", cashMovementSchema);
export type AccountDocument = InferSchemaType<typeof accountSchema> & { _id: Types.ObjectId };

import { createHash, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  ErrorCode,
  type CashMovementInput,
  type CloseCashSessionInput,
  type CreateExpenseCategoryInput,
  type CreateExpenseInput,
  type CreateJournalInput,
  type OpenCashSessionInput,
  type ReverseJournalInput,
} from "@retail/shared";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import { BranchModel } from "../business/branch.model.js";
import { CustomerProfileModel } from "../customers/customer.models.js";
import { StockBalanceModel } from "../inventory/inventory.models.js";
import { SupplierModel } from "../purchasing/purchasing.models.js";
import { FileModel } from "../storage/file.model.js";
import { requireMatchingFileMime } from "../storage/fileType.js";
import type { ObjectStorage } from "../storage/objectStorage.js";
import { recordStaffUpdate } from "../notifications/domainEvents.js";
import {
  AccountModel,
  CashMovementModel,
  CashSessionModel,
  ExpenseCategoryModel,
  ExpenseModel,
  JournalEntryModel,
} from "./accounting.models.js";

export const AccountCode = {
  CASH: "1000",
  BANK: "1010",
  RECEIVABLE: "1100",
  INVENTORY: "1200",
  PAYABLE: "2000",
  WALLET: "2100",
  TAX: "2200",
  EQUITY: "3000",
  REVENUE: "4000",
  DISCOUNT: "4100",
  COGS: "5000",
  INVENTORY_LOSS: "5100",
  CASH_VARIANCE: "5200",
  EXPENSE: "6000",
} as const;

const defaultAccounts = [
  { code: AccountCode.CASH, name: "Cash on hand", type: "asset" },
  { code: AccountCode.BANK, name: "Bank", type: "asset" },
  { code: AccountCode.RECEIVABLE, name: "Accounts receivable", type: "asset" },
  { code: AccountCode.INVENTORY, name: "Inventory", type: "asset" },
  { code: AccountCode.PAYABLE, name: "Accounts payable", type: "liability" },
  { code: AccountCode.WALLET, name: "Customer wallet / advances", type: "liability" },
  { code: AccountCode.TAX, name: "Tax payable", type: "liability" },
  { code: AccountCode.EQUITY, name: "Owner equity", type: "equity" },
  { code: AccountCode.REVENUE, name: "Sales revenue", type: "income" },
  { code: AccountCode.DISCOUNT, name: "Sales discounts", type: "income" },
  { code: AccountCode.COGS, name: "Cost of goods sold", type: "expense" },
  { code: AccountCode.INVENTORY_LOSS, name: "Inventory loss / damage", type: "expense" },
  { code: AccountCode.CASH_VARIANCE, name: "Cash over / short", type: "expense" },
  { code: AccountCode.EXPENSE, name: "Operating expenses", type: "expense" },
] as const;

export type JournalLineInput = {
  accountCode: string;
  debitMinor?: number;
  creditMinor?: number;
};

type BranchScope = string[];
type JournalDateFilters = { from?: string; to?: string };

function parseJournalDate(value: string | undefined, endOfDay: boolean) {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Dates must use YYYY-MM-DD");
  }
  return new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
}

const allowedProofMimes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const maxProofBytes = 2 * 1024 * 1024;

export class AccountingService {
  constructor(private readonly storage: ObjectStorage) {}

  cashOrBank(method: string) {
    return method === "cash" ? AccountCode.CASH : AccountCode.BANK;
  }

  async ensureChart(businessId: string, session?: mongoose.ClientSession) {
    for (const account of defaultAccounts) {
      await AccountModel.updateOne(
        { businessId, code: account.code },
        { $setOnInsert: { businessId, ...account, isSystem: true } },
        { upsert: true, ...(session ? { session } : {}) },
      );
    }
  }

  async listAccounts(businessId: string) {
    await this.ensureChart(businessId);
    const accounts = await AccountModel.find({ businessId }).sort({ code: 1 });
    return accounts.map((account) => ({
      id: account._id.toString(),
      code: account.code,
      name: account.name,
      type: account.type,
      isSystem: account.isSystem,
    }));
  }

  async post(
    businessId: string,
    actorId: string,
    input: {
      memo: string;
      sourceType: string;
      sourceId: string;
      eventKey: string;
      lines: JournalLineInput[];
      reversalOfId?: string;
    },
    session: mongoose.ClientSession,
  ) {
    const existing = await JournalEntryModel.findOne({
      businessId,
      sourceType: input.sourceType,
      sourceId: input.sourceId,
      eventKey: input.eventKey,
    }).session(session);
    if (existing) return existing;

    await this.ensureChart(businessId, session);
    const lines = input.lines
      .map((line) => ({
        accountCode: line.accountCode,
        debitMinor: line.debitMinor ?? 0,
        creditMinor: line.creditMinor ?? 0,
      }))
      .filter((line) => line.debitMinor > 0 || line.creditMinor > 0);
    if (lines.length < 2) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "A journal needs at least two lines");
    }
    const debit = lines.reduce((sum, line) => sum + line.debitMinor, 0);
    const credit = lines.reduce((sum, line) => sum + line.creditMinor, 0);
    if (debit !== credit) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Journal debits and credits must balance");
    }
    for (const line of lines) {
      if (line.debitMinor > 0 && line.creditMinor > 0) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "A journal line cannot be both debit and credit");
      }
    }

    const accounts = await AccountModel.find({
      businessId,
      code: { $in: [...new Set(lines.map((line) => line.accountCode))] },
    }).session(session);
    const byCode = new Map(accounts.map((account) => [account.code, account]));
    const storedLines = lines.map((line) => {
      const account = byCode.get(line.accountCode);
      if (!account) throw new AppError(ErrorCode.NOT_FOUND, `Account ${line.accountCode} was not found`);
      return {
        accountId: account._id,
        accountCode: account.code,
        debitMinor: line.debitMinor,
        creditMinor: line.creditMinor,
      };
    });

    const [created] = await JournalEntryModel.create(
      [
        {
          businessId,
          memo: input.memo,
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          eventKey: input.eventKey,
          lines: storedLines,
          actorId,
          postedAt: new Date(),
          ...(input.reversalOfId ? { reversalOfId: input.reversalOfId } : {}),
        },
      ],
      { session },
    );
    if (!created) throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to post journal");
    return created;
  }

  async findPosted(
    businessId: string,
    sourceType: string,
    sourceId: string,
    eventKey: string,
    session: mongoose.ClientSession,
  ) {
    return JournalEntryModel.findOne({ businessId, sourceType, sourceId, eventKey }).session(session);
  }

  async reversePosted(
    businessId: string,
    actorId: string,
    journalId: string,
    reason: string,
    session: mongoose.ClientSession,
  ) {
    const original = await JournalEntryModel.findOne({ _id: journalId, businessId }).session(session);
    if (!original) throw new AppError(ErrorCode.NOT_FOUND, "Journal was not found");
    if (original.reversedById) throw new AppError(ErrorCode.CONFLICT, "This journal is already reversed");
    if (original.reversalOfId) throw new AppError(ErrorCode.CONFLICT, "A reversal journal cannot be reversed again");
    const reversal = await this.post(
      businessId,
      actorId,
      {
        memo: reason,
        sourceType: "journal_reversal",
        sourceId: original._id.toString(),
        eventKey: "reverse",
        reversalOfId: original._id.toString(),
        lines: original.lines.map((line) => ({
          accountCode: line.accountCode,
          debitMinor: line.creditMinor,
          creditMinor: line.debitMinor,
        })),
      },
      session,
    );
    original.reversedById = reversal._id;
    await original.save({ session });
    return reversal;
  }

  async listJournals(businessId: string) {
    const journals = await JournalEntryModel.find({ businessId }).sort({ postedAt: -1 }).limit(100);
    return journals.map((journal) => this.toPublicJournal(journal));
  }

  async getJournal(businessId: string, journalId: string) {
    const journal = await JournalEntryModel.findOne({ _id: journalId, businessId });
    if (!journal) throw new AppError(ErrorCode.NOT_FOUND, "Journal was not found");
    return this.toPublicJournal(journal);
  }

  async createManualJournal(businessId: string, actorId: string, input: CreateJournalInput) {
    const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    if (input.idempotencyKey) {
      const existing = await JournalEntryModel.findOne({
        businessId,
        sourceType: "manual",
        eventKey: input.idempotencyKey,
      });
      if (existing) return this.toPublicJournal(existing);
    }
    const journal = await withTransaction(async (session) => {
      const sourceId = new mongoose.Types.ObjectId().toString();
      return this.post(
        businessId,
        actorId,
        {
          memo: input.memo,
          sourceType: "manual",
          sourceId,
          eventKey: input.idempotencyKey ?? requestHash,
          lines: input.lines,
        },
        session,
      );
    });
    return this.toPublicJournal(journal);
  }

  async reverseJournal(businessId: string, actorId: string, journalId: string, input: ReverseJournalInput) {
    const reversed = await withTransaction(async (session) => {
      return this.reversePosted(businessId, actorId, journalId, input.reason, session);
    });
    return this.toPublicJournal(reversed);
  }

  async listExpenseCategories(businessId: string) {
    const categories = await ExpenseCategoryModel.find({ businessId }).sort({ name: 1 });
    return categories.map((category) => ({ id: category._id.toString(), name: category.name }));
  }

  async createExpenseCategory(businessId: string, input: CreateExpenseCategoryInput) {
    const existing = await ExpenseCategoryModel.findOne({ businessId, name: input.name });
    if (existing) throw new AppError(ErrorCode.CONFLICT, "This expense category already exists");
    const created = await ExpenseCategoryModel.create({ businessId, name: input.name });
    return { id: created._id.toString(), name: created.name };
  }

  async listExpenses(businessId: string, allowedBranchIds: BranchScope) {
    const expenses = await ExpenseModel.find({
      businessId,
      ...(allowedBranchIds.length > 0 ? { branchId: { $in: allowedBranchIds } } : {}),
    })
      .sort({ incurredOn: -1, createdAt: -1 })
      .limit(100);
    return expenses.map((expense) => this.toPublicExpense(expense));
  }

  async createExpense(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    input: CreateExpenseInput,
  ) {
    this.assertBranch(allowedBranchIds, input.branchId);
    const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
    if (input.idempotencyKey) {
      const existing = await ExpenseModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
        }
        return this.toPublicExpense(existing);
      }
    }

    const expense = await withTransaction(async (session) => {
      const category = await ExpenseCategoryModel.findOne({ _id: input.categoryId, businessId }).session(session);
      if (!category) throw new AppError(ErrorCode.NOT_FOUND, "Expense category was not found");
      const branch = await BranchModel.findOne({ _id: input.branchId, businessId, status: "active" }).session(session);
      if (!branch) throw new AppError(ErrorCode.NOT_FOUND, "Branch was not found");
      const [created] = await ExpenseModel.create(
        [
          {
            businessId,
            categoryId: input.categoryId,
            branchId: input.branchId,
            amountMinor: input.amountMinor,
            paymentAccount: input.paymentAccount,
            incurredOn: input.incurredOn,
            createdBy: actorId,
            ...(input.note ? { note: input.note } : {}),
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey, requestHash } : {}),
          },
        ],
        { session },
      );
      if (!created) throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create expense");
      const journal = await this.post(
        businessId,
        actorId,
        {
          memo: `Expense ${category.name}`,
          sourceType: "expense",
          sourceId: created._id.toString(),
          eventKey: "create",
          lines: [
            { accountCode: AccountCode.EXPENSE, debitMinor: input.amountMinor },
            { accountCode: this.cashOrBank(input.paymentAccount), creditMinor: input.amountMinor },
          ],
        },
        session,
      );
      created.journalId = journal._id;
      await created.save({ session });
      if (input.paymentAccount === "cash") {
        await this.recordCashIfOpen(
          businessId,
          input.branchId,
          actorId,
          "out",
          input.amountMinor,
          "Expense",
          "expense",
          created._id.toString(),
          session,
        );
      }
      return created;
    });
    return this.toPublicExpense(expense);
  }

  async addExpenseAttachment(
    businessId: string,
    actorId: string,
    expenseId: string,
    file: { buffer: Buffer; mimetype: string; size: number },
  ) {
    const expense = await ExpenseModel.findOne({ _id: expenseId, businessId });
    if (!expense) throw new AppError(ErrorCode.NOT_FOUND, "Expense was not found");
    requireMatchingFileMime(
      file.buffer,
      file.mimetype,
      allowedProofMimes,
      "Only PDF, JPEG, PNG, and WebP files are allowed",
    );
    if (file.size <= 0 || file.size > maxProofBytes) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Attachment must be between 1 byte and 2 MB");
    }
    const extension =
      file.mimetype === "application/pdf" ? "pdf" : file.mimetype === "image/png" ? "png" : file.mimetype === "image/webp" ? "webp" : "jpg";
    const stored = await this.storage.put(`${businessId}/expenses/${expenseId}/${randomUUID()}.${extension}`, file.buffer, file.mimetype);
    const record = await FileModel.create({
      businessId,
      ownerType: "expense",
      ownerId: expense._id,
      storageKey: stored.key,
      mime: stored.mime,
      size: stored.size,
      checksum: stored.checksum,
      createdBy: actorId,
    });
    return { fileId: record._id.toString(), mime: record.mime, size: record.size };
  }

  async listCashSessions(businessId: string, allowedBranchIds: BranchScope) {
    const sessions = await CashSessionModel.find({
      businessId,
      ...(allowedBranchIds.length > 0 ? { branchId: { $in: allowedBranchIds } } : {}),
    })
      .sort({ openedAt: -1 })
      .limit(50);
    return sessions.map((session) => this.toPublicSession(session));
  }

  async openCashSession(businessId: string, actorId: string, allowedBranchIds: BranchScope, input: OpenCashSessionInput) {
    this.assertBranch(allowedBranchIds, input.branchId);
    const branch = await BranchModel.findOne({ _id: input.branchId, businessId, status: "active" });
    if (!branch) throw new AppError(ErrorCode.NOT_FOUND, "Branch was not found");
    const existing = await CashSessionModel.findOne({ businessId, branchId: input.branchId, status: "open" });
    if (existing) throw new AppError(ErrorCode.CONFLICT, "This branch already has an open cash session");
    const created = await CashSessionModel.create({
      businessId,
      branchId: input.branchId,
      openedBy: actorId,
      openingFloatMinor: input.openingFloatMinor,
      status: "open",
      openedAt: new Date(),
      ...(input.note ? { note: input.note } : {}),
    });
    await recordStaffUpdate(businessId, {
      branchId: input.branchId,
      summary: "Cash session opened",
      assignedUserId: actorId,
    });
    return this.toPublicSession(created);
  }

  async addCashMovement(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    sessionId: string,
    input: CashMovementInput,
  ) {
    const movement = await withTransaction(async (session) => {
      const cashSession = await CashSessionModel.findOne({ _id: sessionId, businessId, status: "open" }).session(session);
      if (!cashSession) throw new AppError(ErrorCode.NOT_FOUND, "Open cash session was not found");
      this.assertBranch(allowedBranchIds, cashSession.branchId.toString());
      const sourceId = new mongoose.Types.ObjectId().toString();
      const [created] = await CashMovementModel.create(
        [
          {
            businessId,
            sessionId: cashSession._id,
            branchId: cashSession.branchId,
            direction: input.direction,
            amountMinor: input.amountMinor,
            reason: input.reason,
            sourceType: "cash_manual",
            sourceId,
            actorId,
          },
        ],
        { session },
      );
      if (!created) throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to record cash movement");
      await this.post(
        businessId,
        actorId,
        {
          memo: input.reason,
          sourceType: "cash_manual",
          sourceId,
          eventKey: "create",
          lines:
            input.direction === "in"
              ? [
                  { accountCode: AccountCode.CASH, debitMinor: input.amountMinor },
                  { accountCode: AccountCode.EQUITY, creditMinor: input.amountMinor },
                ]
              : [
                  { accountCode: AccountCode.EQUITY, debitMinor: input.amountMinor },
                  { accountCode: AccountCode.CASH, creditMinor: input.amountMinor },
                ],
        },
        session,
      );
      return created;
    });
    return {
      id: movement._id.toString(),
      direction: movement.direction,
      amountMinor: movement.amountMinor,
      reason: movement.reason,
    };
  }

  async closeCashSession(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    sessionId: string,
    input: CloseCashSessionInput,
  ) {
    const closed = await withTransaction(async (session) => {
      const cashSession = await CashSessionModel.findOne({ _id: sessionId, businessId, status: "open" }).session(session);
      if (!cashSession) throw new AppError(ErrorCode.NOT_FOUND, "Open cash session was not found");
      this.assertBranch(allowedBranchIds, cashSession.branchId.toString());
      const expected = await this.expectedCash(cashSession._id.toString(), cashSession.openingFloatMinor, session);
      const variance = input.countedCashMinor - expected;
      cashSession.status = "closed";
      cashSession.closedBy = new mongoose.Types.ObjectId(actorId);
      cashSession.closedAt = new Date();
      cashSession.expectedCashMinor = expected;
      cashSession.countedCashMinor = input.countedCashMinor;
      cashSession.varianceMinor = variance;
      if (input.note) cashSession.note = input.note;
      await cashSession.save({ session });
      if (variance !== 0) {
        const amount = Math.abs(variance);
        await this.post(
          businessId,
          actorId,
          {
            memo: "Cash session variance",
            sourceType: "cash_session",
            sourceId: cashSession._id.toString(),
            eventKey: "close",
            lines:
              variance > 0
                ? [
                    { accountCode: AccountCode.CASH, debitMinor: amount },
                    { accountCode: AccountCode.CASH_VARIANCE, creditMinor: amount },
                  ]
                : [
                    { accountCode: AccountCode.CASH_VARIANCE, debitMinor: amount },
                    { accountCode: AccountCode.CASH, creditMinor: amount },
                  ],
          },
          session,
        );
      }
      return cashSession;
    });
    await recordStaffUpdate(businessId, {
      branchId: closed.branchId.toString(),
      summary: "Cash session closed",
      assignedUserId: actorId,
    });
    return this.toPublicSession(closed);
  }

  async recordCashIfOpen(
    businessId: string,
    branchId: string,
    actorId: string,
    direction: "in" | "out",
    amountMinor: number,
    reason: string,
    sourceType: string,
    sourceId: string,
    session: mongoose.ClientSession,
  ) {
    if (amountMinor <= 0) return;
    const cashSession = await CashSessionModel.findOne({ businessId, branchId, status: "open" }).session(session);
    if (!cashSession) return;
    const existing = await CashMovementModel.findOne({ businessId, sourceType, sourceId }).session(session);
    if (existing) return;
    await CashMovementModel.create(
      [
        {
          businessId,
          sessionId: cashSession._id,
          branchId,
          direction,
          amountMinor,
          reason,
          sourceType,
          sourceId,
          actorId,
        },
      ],
      { session },
    );
  }

  async report(businessId: string, reportKey: string, filters: JournalDateFilters = {}) {
    await this.ensureChart(businessId);
    if (reportKey === "trial-balance") return this.trialBalance(businessId, filters);
    if (reportKey === "profit-loss") return this.profitAndLoss(businessId, filters);
    if (reportKey === "balance-sheet") return this.balanceSheet(businessId, filters);
    if (reportKey === "cash-flow") return this.cashFlow(businessId, filters);
    if (reportKey === "receivables") return this.receivables(businessId);
    if (reportKey === "payables") return this.payables(businessId);
    if (reportKey === "wallet-liability") return this.walletLiability(businessId);
    if (reportKey === "inventory") return this.inventoryAsset(businessId);
    throw new AppError(ErrorCode.NOT_FOUND, "Report was not found");
  }

  private async trialBalance(businessId: string, filters: JournalDateFilters) {
    const balances = await this.accountBalances(businessId, filters);
    const rows = [...balances.values()].map((row) => ({
      code: row.code,
      name: row.name,
      type: row.type,
      debitMinor: row.debitMinor,
      creditMinor: row.creditMinor,
      balanceMinor: row.debitMinor - row.creditMinor,
    }));
    return {
      rows,
      debitMinor: rows.reduce((sum, row) => sum + row.debitMinor, 0),
      creditMinor: rows.reduce((sum, row) => sum + row.creditMinor, 0),
    };
  }

  private async profitAndLoss(businessId: string, filters: JournalDateFilters = {}) {
    const balances = await this.accountBalances(businessId, filters);
    const income = [...balances.values()].filter((row) => row.type === "income");
    const expenses = [...balances.values()].filter((row) => row.type === "expense");
    const revenueMinor = income.reduce((sum, row) => sum + (row.creditMinor - row.debitMinor), 0);
    const expenseMinor = expenses.reduce((sum, row) => sum + (row.debitMinor - row.creditMinor), 0);
    return {
      income: income.map((row) => ({ code: row.code, name: row.name, amountMinor: row.creditMinor - row.debitMinor })),
      expenses: expenses.map((row) => ({ code: row.code, name: row.name, amountMinor: row.debitMinor - row.creditMinor })),
      revenueMinor,
      expenseMinor,
      profitMinor: revenueMinor - expenseMinor,
    };
  }

  private async balanceSheet(businessId: string, filters: JournalDateFilters) {
    const balances = await this.accountBalances(businessId, filters);
    const section = (type: string) =>
      [...balances.values()]
        .filter((row) => row.type === type)
        .map((row) => ({
          code: row.code,
          name: row.name,
          amountMinor: type === "asset" || type === "expense" ? row.debitMinor - row.creditMinor : row.creditMinor - row.debitMinor,
        }));
    const assets = section("asset");
    const liabilities = section("liability");
    const equity = section("equity");
    const profit = await this.profitAndLoss(businessId, filters);
    return {
      assets,
      liabilities,
      equity: [...equity, { code: "3999", name: "Current profit", amountMinor: profit.profitMinor }],
      assetMinor: assets.reduce((sum, row) => sum + row.amountMinor, 0),
      liabilityMinor: liabilities.reduce((sum, row) => sum + row.amountMinor, 0),
      equityMinor: equity.reduce((sum, row) => sum + row.amountMinor, 0) + profit.profitMinor,
    };
  }

  private async cashFlow(businessId: string, filters: JournalDateFilters) {
    const balances = await this.accountBalances(businessId, filters);
    const cash = balances.get(AccountCode.CASH);
    const bank = balances.get(AccountCode.BANK);
    return {
      cashMinor: (cash?.debitMinor ?? 0) - (cash?.creditMinor ?? 0),
      bankMinor: (bank?.debitMinor ?? 0) - (bank?.creditMinor ?? 0),
    };
  }

  private async receivables(businessId: string) {
    const customers = await CustomerProfileModel.find({ businessId, receivableMinor: { $gt: 0 } }).sort({ name: 1 });
    return {
      totalMinor: customers.reduce((sum, customer) => sum + customer.receivableMinor, 0),
      customers: customers.map((customer) => ({
        id: customer._id.toString(),
        name: customer.name,
        receivableMinor: customer.receivableMinor,
      })),
    };
  }

  private async payables(businessId: string) {
    const suppliers = await SupplierModel.find({ businessId, balanceMinor: { $gt: 0 } }).sort({ name: 1 });
    return {
      totalMinor: suppliers.reduce((sum, supplier) => sum + supplier.balanceMinor, 0),
      suppliers: suppliers.map((supplier) => ({
        id: supplier._id.toString(),
        name: supplier.name,
        balanceMinor: supplier.balanceMinor,
      })),
    };
  }

  private async walletLiability(businessId: string) {
    const customers = await CustomerProfileModel.find({ businessId, walletMinor: { $gt: 0 } }).sort({ name: 1 });
    return {
      totalMinor: customers.reduce((sum, customer) => sum + customer.walletMinor, 0),
      customers: customers.map((customer) => ({
        id: customer._id.toString(),
        name: customer.name,
        walletMinor: customer.walletMinor,
      })),
    };
  }

  private async inventoryAsset(businessId: string) {
    const balances = await StockBalanceModel.find({ businessId });
    const rows = balances.map((balance) => {
      const quantity = Number(balance.onHand.toString());
      const valueMinor = Math.round(quantity * balance.avgCostMinor);
      return {
        branchId: balance.branchId.toString(),
        variantId: balance.variantId.toString(),
        onHand: balance.onHand.toString(),
        avgCostMinor: balance.avgCostMinor,
        valueMinor,
      };
    });
    return { totalMinor: rows.reduce((sum, row) => sum + row.valueMinor, 0), rows };
  }

  private async accountBalances(businessId: string, filters: JournalDateFilters = {}) {
    const accounts = await AccountModel.find({ businessId });
    const from = parseJournalDate(filters.from, false);
    const to = parseJournalDate(filters.to, true);
    const journals = await JournalEntryModel.find({
      businessId,
      ...(from || to
        ? {
            postedAt: {
              ...(from ? { $gte: from } : {}),
              ...(to ? { $lte: to } : {}),
            },
          }
        : {}),
    });
    const map = new Map(
      accounts.map((account) => [
        account.code,
        { code: account.code, name: account.name, type: account.type, debitMinor: 0, creditMinor: 0 },
      ]),
    );
    for (const journal of journals) {
      for (const line of journal.lines) {
        const row = map.get(line.accountCode);
        if (!row) continue;
        row.debitMinor += line.debitMinor;
        row.creditMinor += line.creditMinor;
      }
    }
    return map;
  }

  private async expectedCash(sessionId: string, openingFloatMinor: number, session: mongoose.ClientSession) {
    const movements = await CashMovementModel.find({ sessionId }).session(session);
    return movements.reduce(
      (sum, movement) => sum + (movement.direction === "in" ? movement.amountMinor : -movement.amountMinor),
      openingFloatMinor,
    );
  }

  private assertBranch(allowedBranchIds: BranchScope, branchId: string) {
    if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(branchId)) {
      throw new AppError(ErrorCode.FORBIDDEN, "You cannot use this branch");
    }
  }

  private toPublicJournal(journal: {
    _id: { toString(): string };
    memo: string;
    sourceType: string;
    sourceId: string;
    eventKey: string;
    lines: Array<{ accountCode: string; debitMinor: number; creditMinor: number }>;
    reversalOfId?: { toString(): string } | null;
    reversedById?: { toString(): string } | null;
    postedAt: Date;
  }) {
    return {
      id: journal._id.toString(),
      memo: journal.memo,
      sourceType: journal.sourceType,
      sourceId: journal.sourceId,
      eventKey: journal.eventKey,
      lines: journal.lines.map((line) => ({
        accountCode: line.accountCode,
        debitMinor: line.debitMinor,
        creditMinor: line.creditMinor,
      })),
      reversalOfId: journal.reversalOfId?.toString() ?? null,
      reversedById: journal.reversedById?.toString() ?? null,
      postedAt: journal.postedAt,
    };
  }

  private toPublicExpense(expense: {
    _id: { toString(): string };
    categoryId: { toString(): string };
    branchId: { toString(): string };
    amountMinor: number;
    paymentAccount: string;
    incurredOn: string;
    note?: string | null;
    journalId?: { toString(): string } | null;
  }) {
    return {
      id: expense._id.toString(),
      categoryId: expense.categoryId.toString(),
      branchId: expense.branchId.toString(),
      amountMinor: expense.amountMinor,
      paymentAccount: expense.paymentAccount,
      incurredOn: expense.incurredOn,
      note: expense.note ?? null,
      journalId: expense.journalId?.toString() ?? null,
    };
  }

  private toPublicSession(session: {
    _id: { toString(): string };
    branchId: { toString(): string };
    status: string;
    openingFloatMinor: number;
    expectedCashMinor?: number | null;
    countedCashMinor?: number | null;
    varianceMinor?: number | null;
    openedAt: Date;
    closedAt?: Date | null;
  }) {
    return {
      id: session._id.toString(),
      branchId: session.branchId.toString(),
      status: session.status,
      openingFloatMinor: session.openingFloatMinor,
      expectedCashMinor: session.expectedCashMinor ?? null,
      countedCashMinor: session.countedCashMinor ?? null,
      varianceMinor: session.varianceMinor ?? null,
      openedAt: session.openedAt,
      closedAt: session.closedAt ?? null,
    };
  }
}

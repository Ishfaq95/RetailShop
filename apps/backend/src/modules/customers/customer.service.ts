import mongoose from "mongoose";
import {
  ErrorCode,
  type CreateCustomerInput,
  type CustomerAdjustmentInput,
  type CustomerChargeInput,
  type CustomerPaymentInput,
  type UpdateCustomerInput,
  type WalletAdjustmentInput,
  type WalletSpendInput,
  type WalletTopupInput,
} from "@retail/shared";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import { AuditLogModel } from "../audit/audit.model.js";
import { UserModel } from "../auth/user.model.js";
import { BusinessModel } from "../business/business.model.js";
import { CustomerLedgerModel, CustomerProfileModel, WalletLedgerModel } from "./customer.models.js";
import { AccountCode, type AccountingService } from "../accounting/accounting.service.js";

type LedgerKind = "receivable" | "wallet";

export class CustomerService {
  constructor(private readonly accounting?: AccountingService) {}

  async list(businessId: string, page: number, limit: number) {
    const filter = { businessId };
    const [total, customers] = await Promise.all([
      CustomerProfileModel.countDocuments(filter),
      CustomerProfileModel.find(filter)
        .sort({ name: 1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ]);
    return { total, customers: customers.map((customer) => this.toPublic(customer)) };
  }

  async get(businessId: string, customerId: string) {
    return this.toPublic(await this.requireCustomer(businessId, customerId));
  }

  async ensureLinkedProfile(businessId: string, user: { id: string; name: string; email: string | null; phone: string | null }) {
    const existing = await CustomerProfileModel.findOne({ businessId, userId: user.id });
    if (existing) return this.toPublic(existing);
    try {
      const [created] = await CustomerProfileModel.create([
        {
          businessId,
          userId: user.id,
          name: user.name,
          receivableMinor: 0,
          walletMinor: 0,
          active: true,
          ...(user.phone ? { phone: user.phone } : {}),
          ...(user.email ? { email: user.email } : {}),
        },
      ]);
      if (!created) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create customer profile");
      }
      return this.toPublic(created);
    } catch (error) {
      const raced = await CustomerProfileModel.findOne({ businessId, userId: user.id });
      if (raced) return this.toPublic(raced);
      throw error;
    }
  }

  async getLinkedAccount(businessId: string, userId: string) {
    const customer = await CustomerProfileModel.findOne({ businessId, userId });
    if (!customer) {
      throw new AppError(ErrorCode.NOT_FOUND, "Customer profile was not found");
    }
    return this.toPublic(customer);
  }

  async listLinkedAccounts(userId: string) {
    const profiles = await CustomerProfileModel.find({ userId, active: true }).sort({ updatedAt: -1 });
    const businesses = await BusinessModel.find({
      _id: { $in: profiles.map((profile) => profile.businessId) },
      status: { $in: ["trial", "active", "past_due"] },
    });
    const businessById = new Map(businesses.map((business) => [business._id.toString(), business]));
    return profiles.flatMap((profile) => {
      const business = businessById.get(profile.businessId.toString());
      if (!business) return [];
      return [
        {
          businessId: business._id.toString(),
          shopName: business.name,
          slug: business.slug,
          receivableMinor: profile.receivableMinor,
          walletMinor: profile.walletMinor,
        },
      ];
    });
  }

  async create(businessId: string, actorId: string, input: CreateCustomerInput, requestId: string) {
    if (input.userId) {
      const user = await UserModel.findById(input.userId);
      if (!user) {
        throw new AppError(ErrorCode.NOT_FOUND, "User was not found");
      }
      const linked = await CustomerProfileModel.findOne({ businessId, userId: input.userId });
      if (linked) {
        throw new AppError(ErrorCode.CONFLICT, "This user is already a customer of the business");
      }
    }
    await this.assertUniqueContact(businessId, input.phone, input.email);

    const customer = await withTransaction(async (session) => {
      const [created] = await CustomerProfileModel.create(
        [
          {
            businessId,
            name: input.name,
            receivableMinor: 0,
            walletMinor: 0,
            active: true,
            ...(input.userId ? { userId: input.userId } : {}),
            ...(input.phone ? { phone: input.phone } : {}),
            ...(input.email ? { email: input.email } : {}),
            ...(input.notes ? { notes: input.notes } : {}),
          },
        ],
        { session },
      );
      if (!created) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create customer");
      }
      if (input.openingReceivableMinor !== 0) {
        const posted = await this.postBalance({
          kind: "receivable",
          businessId,
          customerId: created._id.toString(),
          type: "opening",
          amountMinor: input.openingReceivableMinor,
          sourceType: "customer",
          sourceId: created._id.toString(),
          actorId,
          reason: "Opening receivable",
          session,
          expectedBalance: 0,
        });
        created.receivableMinor = posted.receivableMinor;
        await this.accounting?.post(
          businessId,
          actorId,
          {
            memo: "Opening receivable",
            sourceType: "customer",
            sourceId: created._id.toString(),
            eventKey: "opening",
            lines: [
              { accountCode: AccountCode.RECEIVABLE, debitMinor: input.openingReceivableMinor },
              { accountCode: AccountCode.EQUITY, creditMinor: input.openingReceivableMinor },
            ],
          },
          session,
        );
      }
      return created;
    });

    await AuditLogModel.create({
      actorId,
      businessId,
      action: "customer.create",
      entityType: "customer",
      entityId: customer._id.toString(),
      summary: `Created customer ${input.name}`,
      requestId,
    });
    return this.toPublic(customer);
  }

  async update(businessId: string, customerId: string, input: UpdateCustomerInput) {
    const customer = await this.requireCustomer(businessId, customerId);
    if (input.phone || input.email) {
      await this.assertUniqueContact(businessId, input.phone ?? undefined, input.email ?? undefined, customerId);
    }
    if (input.name) customer.name = input.name;
    if (input.phone === null) customer.set("phone", undefined);
    if (typeof input.phone === "string") customer.phone = input.phone;
    if (input.email === null) customer.set("email", undefined);
    if (typeof input.email === "string") customer.email = input.email;
    if (input.notes === null) customer.set("notes", undefined);
    if (typeof input.notes === "string") customer.notes = input.notes;
    if (input.active !== undefined) customer.active = input.active;
    await customer.save();
    return this.toPublic(customer);
  }

  async statement(businessId: string, customerId: string) {
    const customer = await this.requireCustomer(businessId, customerId);
    const entries = await CustomerLedgerModel.find({ businessId, customerId }).sort({ createdAt: 1 });
    return {
      customer: this.toPublic(customer),
      receivableMinor: customer.receivableMinor,
      entries: entries.map((entry) => ({
        id: entry._id.toString(),
        type: entry.type,
        amountMinor: entry.amountMinor,
        balanceAfterMinor: entry.balanceAfterMinor,
        method: entry.method ?? null,
        reason: entry.reason ?? null,
        createdAt: entry.createdAt,
      })),
    };
  }

  async wallet(businessId: string, customerId: string) {
    const customer = await this.requireCustomer(businessId, customerId);
    const entries = await WalletLedgerModel.find({ businessId, customerId }).sort({ createdAt: 1 });
    return {
      customer: this.toPublic(customer),
      walletMinor: customer.walletMinor,
      entries: entries.map((entry) => ({
        id: entry._id.toString(),
        type: entry.type,
        amountMinor: entry.amountMinor,
        balanceAfterMinor: entry.balanceAfterMinor,
        method: entry.method ?? null,
        reason: entry.reason ?? null,
        createdAt: entry.createdAt,
      })),
    };
  }

  async charge(businessId: string, actorId: string, customerId: string, input: CustomerChargeInput, requestId: string) {
    const result = await this.replayOrPost(businessId, customerId, "receivable", input.idempotencyKey, input.amountMinor, () =>
      this.postBalance({
        kind: "receivable",
        businessId,
        customerId,
        type: "charge",
        amountMinor: input.amountMinor,
        sourceType: "customer_charge",
        sourceId: customerId,
        actorId,
        reason: input.reason,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      }),
    );
    await this.audit(actorId, businessId, requestId, "customer.charge", customerId, `Charged receivable ${input.amountMinor}`);
    await this.postStandaloneJournal(businessId, actorId, "receivable", customerId, input.idempotencyKey, "customer_charge", [
      { accountCode: AccountCode.RECEIVABLE, debitMinor: input.amountMinor },
      { accountCode: AccountCode.REVENUE, creditMinor: input.amountMinor },
    ]);
    return result;
  }

  async payReceivable(
    businessId: string,
    actorId: string,
    customerId: string,
    input: CustomerPaymentInput,
    requestId: string,
  ) {
    const result = await this.replayOrPost(businessId, customerId, "receivable", input.idempotencyKey, -input.amountMinor, () =>
      this.postBalance({
        kind: "receivable",
        businessId,
        customerId,
        type: "payment",
        amountMinor: -input.amountMinor,
        sourceType: "customer_payment",
        sourceId: customerId,
        actorId,
        method: input.method,
        ...(input.note ? { reason: input.note } : {}),
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      }),
    );
    await this.audit(actorId, businessId, requestId, "customer.pay", customerId, `Received customer payment ${input.amountMinor}`);
    await this.postStandaloneJournal(businessId, actorId, "receivable", customerId, input.idempotencyKey, "customer_payment", [
      { accountCode: this.accounting?.cashOrBank(input.method) ?? AccountCode.CASH, debitMinor: input.amountMinor },
      { accountCode: AccountCode.RECEIVABLE, creditMinor: input.amountMinor },
    ]);
    return result;
  }

  async adjustReceivable(
    businessId: string,
    actorId: string,
    customerId: string,
    input: CustomerAdjustmentInput,
    requestId: string,
  ) {
    const amount = input.direction === "increase" ? input.amountMinor : -input.amountMinor;
    const result = await this.postBalance({
      kind: "receivable",
      businessId,
      customerId,
      type: "adjustment",
      amountMinor: amount,
      sourceType: "customer_adjustment",
      sourceId: customerId,
      actorId,
      reason: input.reason,
    });
    await this.audit(actorId, businessId, requestId, "customer.adjust", customerId, `${input.direction} receivable`);
    return result;
  }

  async topUp(businessId: string, actorId: string, input: WalletTopupInput, requestId: string) {
    const result = await this.replayOrPost(businessId, input.customerId, "wallet", input.idempotencyKey, input.amountMinor, () =>
      this.postBalance({
        kind: "wallet",
        businessId,
        customerId: input.customerId,
        type: "top_up",
        amountMinor: input.amountMinor,
        sourceType: "wallet_topup",
        sourceId: input.customerId,
        actorId,
        method: input.method,
        ...(input.note ? { reason: input.note } : {}),
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      }),
    );
    await this.audit(actorId, businessId, requestId, "wallet.topup", input.customerId, `Wallet top-up ${input.amountMinor}`);
    await this.postStandaloneJournal(businessId, actorId, "wallet", input.customerId, input.idempotencyKey, "wallet_topup", [
      { accountCode: this.accounting?.cashOrBank(input.method) ?? AccountCode.CASH, debitMinor: input.amountMinor },
      { accountCode: AccountCode.WALLET, creditMinor: input.amountMinor },
    ]);
    return result;
  }

  async adjustWallet(businessId: string, actorId: string, input: WalletAdjustmentInput, requestId: string) {
    const amount = input.direction === "increase" ? input.amountMinor : -input.amountMinor;
    const result = await this.postBalance({
      kind: "wallet",
      businessId,
      customerId: input.customerId,
      type: "adjustment",
      amountMinor: amount,
      sourceType: "wallet_adjustment",
      sourceId: input.customerId,
      actorId,
      reason: input.reason,
    });
    await this.audit(actorId, businessId, requestId, "wallet.adjust", input.customerId, `${input.direction} wallet`);
    return result;
  }

  async postReceivablePayment(
    businessId: string,
    customerId: string,
    amountMinor: number,
    actorId: string,
    sourceId: string,
    method: "cash" | "bank" | "card" | "wallet" | "other",
    session: mongoose.ClientSession,
  ) {
    return this.postBalance({
      kind: "receivable",
      businessId,
      customerId,
      type: "payment",
      amountMinor: -amountMinor,
      sourceType: "payment",
      sourceId,
      actorId,
      method,
      reason: "Recorded payment",
      session,
    });
  }

  async postReceivableRefund(
    businessId: string,
    customerId: string,
    amountMinor: number,
    actorId: string,
    sourceId: string,
    session: mongoose.ClientSession,
  ) {
    return this.postBalance({
      kind: "receivable",
      businessId,
      customerId,
      type: "return",
      amountMinor,
      sourceType: "refund",
      sourceId,
      actorId,
      reason: "Payment refund",
      session,
    });
  }

  async postWalletPaymentSpend(
    businessId: string,
    customerId: string,
    amountMinor: number,
    actorId: string,
    paymentId: string,
    session: mongoose.ClientSession,
  ) {
    return this.postBalance({
      kind: "wallet",
      businessId,
      customerId,
      type: "spend",
      amountMinor: -amountMinor,
      sourceType: "payment",
      sourceId: paymentId,
      actorId,
      reason: "Wallet payment",
      session,
    });
  }

  async postWalletPaymentRefund(
    businessId: string,
    customerId: string,
    amountMinor: number,
    actorId: string,
    refundId: string,
    session: mongoose.ClientSession,
  ) {
    return this.postBalance({
      kind: "wallet",
      businessId,
      customerId,
      type: "refund_in",
      amountMinor,
      sourceType: "refund",
      sourceId: refundId,
      actorId,
      reason: "Refund to wallet",
      session,
    });
  }

  async postOrderCharge(
    businessId: string,
    customerId: string,
    amountMinor: number,
    actorId: string,
    orderId: string,
    session: mongoose.ClientSession,
  ) {
    return this.postBalance({
      kind: "receivable",
      businessId,
      customerId,
      type: "sale",
      amountMinor,
      sourceType: "order",
      sourceId: orderId,
      actorId,
      reason: "Order fulfilment",
      session,
    });
  }

  async postSaleCharge(
    businessId: string,
    customerId: string,
    amountMinor: number,
    actorId: string,
    saleId: string,
    session: mongoose.ClientSession,
  ) {
    return this.postBalance({
      kind: "receivable",
      businessId,
      customerId,
      type: "sale",
      amountMinor,
      sourceType: "sale",
      sourceId: saleId,
      actorId,
      reason: "POS credit sale",
      session,
    });
  }

  async postSaleReceivableReturn(
    businessId: string,
    customerId: string,
    amountMinor: number,
    actorId: string,
    sourceId: string,
    session: mongoose.ClientSession,
  ) {
    return this.postBalance({
      kind: "receivable",
      businessId,
      customerId,
      type: "return",
      amountMinor: -amountMinor,
      sourceType: "sale_return",
      sourceId,
      actorId,
      reason: "Sale return or cancellation",
      session,
    });
  }

  async postSaleWalletSpend(
    businessId: string,
    customerId: string,
    amountMinor: number,
    actorId: string,
    saleId: string,
    session: mongoose.ClientSession,
  ) {
    return this.postBalance({
      kind: "wallet",
      businessId,
      customerId,
      type: "spend",
      amountMinor: -amountMinor,
      sourceType: "sale",
      sourceId: saleId,
      actorId,
      reason: "POS wallet payment",
      session,
    });
  }

  async postSaleWalletRefund(
    businessId: string,
    customerId: string,
    amountMinor: number,
    actorId: string,
    sourceId: string,
    session: mongoose.ClientSession,
  ) {
    return this.postBalance({
      kind: "wallet",
      businessId,
      customerId,
      type: "refund_in",
      amountMinor,
      sourceType: "sale_return",
      sourceId,
      actorId,
      reason: "Sale refund to wallet",
      session,
    });
  }

  async currentReceivable(businessId: string, customerId: string, session: mongoose.ClientSession) {
    const customer = await this.requireActiveCustomer(businessId, customerId, session);
    return customer.receivableMinor;
  }

  async spend(businessId: string, actorId: string, input: WalletSpendInput, requestId: string) {
    const result = await this.replayOrPost(businessId, input.customerId, "wallet", input.idempotencyKey, -input.amountMinor, () =>
      this.postBalance({
        kind: "wallet",
        businessId,
        customerId: input.customerId,
        type: "spend",
        amountMinor: -input.amountMinor,
        sourceType: "wallet_spend",
        sourceId: input.customerId,
        actorId,
        ...(input.note ? { reason: input.note } : {}),
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      }),
    );
    await this.audit(actorId, businessId, requestId, "wallet.spend", input.customerId, `Wallet spend ${input.amountMinor}`);
    await this.postStandaloneJournal(businessId, actorId, "wallet", input.customerId, input.idempotencyKey, "wallet_spend", [
      { accountCode: AccountCode.WALLET, debitMinor: input.amountMinor },
      { accountCode: AccountCode.CASH, creditMinor: input.amountMinor },
    ]);
    return result;
  }

  private async postStandaloneJournal(
    businessId: string,
    actorId: string,
    kind: LedgerKind,
    customerId: string,
    idempotencyKey: string | undefined,
    sourceType: string,
    lines: Array<{ accountCode: string; debitMinor?: number; creditMinor?: number }>,
  ) {
    if (!this.accounting) return;
    const entry =
      kind === "receivable"
        ? idempotencyKey
          ? await CustomerLedgerModel.findOne({ businessId, idempotencyKey })
          : await CustomerLedgerModel.findOne({ businessId, customerId }).sort({ createdAt: -1 })
        : idempotencyKey
          ? await WalletLedgerModel.findOne({ businessId, idempotencyKey })
          : await WalletLedgerModel.findOne({ businessId, customerId }).sort({ createdAt: -1 });
    if (!entry) return;
    await withTransaction(async (session) => {
      await this.accounting!.post(
        businessId,
        actorId,
        {
          memo: sourceType,
          sourceType,
          sourceId: entry._id.toString(),
          eventKey: "create",
          lines,
        },
        session,
      );
    });
  }

  private async replayOrPost(
    businessId: string,
    customerId: string,
    kind: LedgerKind,
    idempotencyKey: string | undefined,
    amountMinor: number,
    post: () => Promise<{ customerId: string; receivableMinor: number; walletMinor: number }>,
  ) {
    if (!idempotencyKey) return post();
    const existing =
      kind === "receivable"
        ? await CustomerLedgerModel.findOne({ businessId, idempotencyKey })
        : await WalletLedgerModel.findOne({ businessId, idempotencyKey });
    if (existing) {
      if (existing.customerId.toString() !== customerId || existing.amountMinor !== amountMinor) {
        throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
      }
      const customer = await this.requireCustomer(businessId, customerId);
      return { customerId, receivableMinor: customer.receivableMinor, walletMinor: customer.walletMinor };
    }
    return post();
  }

  private async postBalance(input: {
    kind: LedgerKind;
    businessId: string;
    customerId: string;
    type: "opening" | "charge" | "payment" | "adjustment" | "sale" | "return" | "top_up" | "spend" | "refund_in";
    amountMinor: number;
    sourceType: string;
    sourceId: string;
    actorId: string;
    reason?: string;
    method?: "cash" | "bank" | "card" | "wallet" | "other";
    idempotencyKey?: string;
    session?: mongoose.ClientSession;
    expectedBalance?: number;
  }) {
    const work = async (session: mongoose.ClientSession) => {
      const customer = await this.requireActiveCustomer(input.businessId, input.customerId, session);
      const field = input.kind === "receivable" ? "receivableMinor" : "walletMinor";
      const current = input.expectedBalance ?? customer[field];
      const next = current + input.amountMinor;
      if (next < 0) {
        throw new AppError(
          ErrorCode.CONFLICT,
          input.kind === "wallet" ? "Wallet balance is not enough" : "Payment is greater than the amount owed",
        );
      }
      const updated = await CustomerProfileModel.updateOne(
        { _id: customer._id, [field]: current },
        { $set: { [field]: next } },
        { session },
      );
      if (updated.modifiedCount !== 1) {
        throw new AppError(ErrorCode.CONFLICT, "Customer balance changed, try again");
      }
      const entry = {
        businessId: input.businessId,
        customerId: input.customerId,
        type: input.type,
        amountMinor: input.amountMinor,
        balanceAfterMinor: next,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        actorId: input.actorId,
        ...(input.method ? { method: input.method } : {}),
        ...(input.reason ? { reason: input.reason } : {}),
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      };
      if (input.kind === "receivable") {
        await CustomerLedgerModel.create(
          [{ ...entry, type: input.type as "opening" | "charge" | "payment" | "adjustment" | "sale" | "return" }],
          { session },
        );
      } else {
        await WalletLedgerModel.create(
          [{ ...entry, type: input.type as "top_up" | "spend" | "refund_in" | "adjustment" }],
          { session },
        );
      }
      return {
        customerId: input.customerId,
        receivableMinor: input.kind === "receivable" ? next : customer.receivableMinor,
        walletMinor: input.kind === "wallet" ? next : customer.walletMinor,
      };
    };

    if (input.session) return work(input.session);
    return withTransaction(work);
  }

  private async requireCustomer(businessId: string, customerId: string, session?: mongoose.ClientSession) {
    const query = CustomerProfileModel.findOne({ _id: customerId, businessId });
    const customer = session ? await query.session(session) : await query;
    if (!customer) {
      throw new AppError(ErrorCode.NOT_FOUND, "Customer was not found");
    }
    return customer;
  }

  private async requireActiveCustomer(businessId: string, customerId: string, session: mongoose.ClientSession) {
    const customer = await this.requireCustomer(businessId, customerId, session);
    if (!customer.active) {
      throw new AppError(ErrorCode.CONFLICT, "Customer is inactive");
    }
    return customer;
  }

  private async assertUniqueContact(businessId: string, phone?: string, email?: string, exceptId?: string) {
    if (phone) {
      const existing = await CustomerProfileModel.findOne({ businessId, phone, ...(exceptId ? { _id: { $ne: exceptId } } : {}) });
      if (existing) throw new AppError(ErrorCode.CONFLICT, "A customer with this phone already exists");
    }
    if (email) {
      const existing = await CustomerProfileModel.findOne({
        businessId,
        email: email.toLowerCase(),
        ...(exceptId ? { _id: { $ne: exceptId } } : {}),
      });
      if (existing) throw new AppError(ErrorCode.CONFLICT, "A customer with this email already exists");
    }
  }

  private async audit(actorId: string, businessId: string, requestId: string, action: string, customerId: string, summary: string) {
    await AuditLogModel.create({
      actorId,
      businessId,
      action,
      entityType: "customer",
      entityId: customerId,
      summary,
      requestId,
    });
  }

  private toPublic(customer: {
    _id: { toString(): string };
    userId?: { toString(): string } | null;
    name: string;
    phone?: string | null;
    email?: string | null;
    notes?: string | null;
    receivableMinor: number;
    walletMinor: number;
    active: boolean;
  }) {
    return {
      id: customer._id.toString(),
      userId: customer.userId?.toString() ?? null,
      name: customer.name,
      phone: customer.phone ?? null,
      email: customer.email ?? null,
      notes: customer.notes ?? null,
      receivableMinor: customer.receivableMinor,
      walletMinor: customer.walletMinor,
      active: customer.active,
    };
  }
}

import { randomBytes, createHash, randomUUID } from "node:crypto";
import {
  ErrorCode,
  sandboxWebhookSchema,
  type ConfirmPaymentInput,
  type CreatePaymentIntentInput,
  type CreateRefundInput,
  type RecordPaymentInput,
} from "@retail/shared";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import type { CustomerService } from "../customers/customer.service.js";
import { CustomerProfileModel } from "../customers/customer.models.js";
import { CustomerOrderModel } from "../orders/order.models.js";
import { SaleModel } from "../sales/sale.models.js";
import { FileModel } from "../storage/file.model.js";
import { requireMatchingFileMime } from "../storage/fileType.js";
import type { ObjectStorage } from "../storage/objectStorage.js";
import type { PaymentGateway } from "./payment.gateway.js";
import { PaymentModel, PaymentWebhookEventModel, RefundModel } from "./payment.models.js";
import { AccountCode, type AccountingService } from "../accounting/accounting.service.js";
import { recordPaymentChange } from "../notifications/domainEvents.js";
import type { Env } from "../../config/env.js";
import type { InventoryService } from "../inventory/inventory.service.js";
import { buildJazzcashForm, jazzcashHashesMatch } from "./jazzcash.js";
import { buildEasypaisaForm, confirmEasypaisaPayment } from "./easypaisa.js";

const allowedProofMimes = new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]);
const maxProofBytes = 2 * 1024 * 1024;

export class PaymentService {
  constructor(
    private readonly customers: CustomerService,
    private readonly storage: ObjectStorage,
    private readonly gateway: PaymentGateway,
    private readonly accounting: AccountingService,
    private readonly env: Env,
    private readonly inventory: InventoryService,
  ) {}

  async list(businessId: string, orderId: string | undefined, saleId: string | undefined, page: number, limit: number) {
    const filter: Record<string, unknown> = { businessId };
    if (orderId) filter.orderId = orderId;
    if (saleId) filter.saleId = saleId;
    const [total, payments] = await Promise.all([
      PaymentModel.countDocuments(filter),
      PaymentModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ]);
    return { total, payments: payments.map((payment) => this.toPublic(payment as never)) };
  }

  async get(businessId: string, paymentId: string) {
    const payment = await PaymentModel.findOne({ _id: paymentId, businessId });
    if (!payment) throw new AppError(ErrorCode.NOT_FOUND, "Payment was not found");
    return this.toPublic(payment as never);
  }

  async record(businessId: string, actorId: string, input: RecordPaymentInput) {
    const requestHash = this.hash(input);
    const replay = await this.replayPayment(businessId, input.idempotencyKey, requestHash);
    if (replay) return replay;

    const pending = input.pending === true;
    if (pending && input.method === "wallet") {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Wallet payments cannot stay pending");
    }

    const payment = await withTransaction(async (session) => {
      await this.requireCustomer(businessId, input.customerId, session);
      const target = await this.requireTarget(businessId, input.customerId, input.orderId, input.saleId, session);
      const pendingMinor = await this.pendingAmount(businessId, input.orderId, input.saleId, session);
      this.assertPayable(target, input.amountMinor, pendingMinor);

      const [created] = await PaymentModel.create(
        [
          {
            businessId,
            customerId: input.customerId,
            ...(input.orderId ? { orderId: input.orderId } : {}),
            ...(input.saleId ? { saleId: input.saleId } : {}),
            method: input.method,
            amountMinor: input.amountMinor,
            refundedMinor: 0,
            status: pending ? "pending" : "paid",
            actorId,
            ...(input.reference ? { reference: input.reference } : {}),
            ...(input.note ? { note: input.note } : {}),
            ...(pending ? {} : { confirmedAt: new Date() }),
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey, requestHash } : {}),
          },
        ],
        { session },
      );
      if (!created) throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to record payment");
      if (!pending) {
        await this.applyPaidPayment(businessId, actorId, created, session);
      }
      await recordPaymentChange(created as never, session);
      return created;
    });

    return this.toPublic(payment as never);
  }

  async createIntent(businessId: string, actorId: string, input: CreatePaymentIntentInput) {
    const requestHash = this.hash(input);
    const replay = await this.replayPayment(businessId, input.idempotencyKey, requestHash);
    if (replay) return replay;

    const payment = await withTransaction(async (session) => {
      await this.requireCustomer(businessId, input.customerId, session);
      const target = await this.requireTarget(businessId, input.customerId, input.orderId, input.saleId, session);
      const pendingMinor = await this.pendingAmount(businessId, input.orderId, input.saleId, session);
      this.assertPayable(target, input.amountMinor, pendingMinor);
      const [created] = await PaymentModel.create(
        [
          {
            businessId,
            customerId: input.customerId,
            ...(input.orderId ? { orderId: input.orderId } : {}),
            ...(input.saleId ? { saleId: input.saleId } : {}),
            method: "gateway",
            provider: this.gateway.provider,
            amountMinor: input.amountMinor,
            refundedMinor: 0,
            status: "pending",
            actorId,
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey, requestHash } : {}),
          },
        ],
        { session },
      );
      if (!created) throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create payment intent");
      const intent = await this.gateway.createIntent(created._id.toString(), input.amountMinor);
      created.reference = intent.providerPaymentId;
      created.provider = intent.provider;
      await created.save({ session });
      await recordPaymentChange(created as never, session);
      return created;
    });

    return this.toPublic(payment as never);
  }

  jazzcashConfigured() {
    return Boolean(this.env.JAZZCASH_MERCHANT_ID && this.env.JAZZCASH_PASSWORD && this.env.JAZZCASH_INTEGRITY_SALT);
  }

  easypaisaConfigured() {
    return Boolean(this.env.EASYPAISA_STORE_ID && this.env.EASYPAISA_HASH_KEY);
  }

  async startCustomerCheckout(userId: string, orderId: string) {
    const order = await CustomerOrderModel.findOne({ _id: orderId, userId });
    if (!order) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
    if (!["jazzcash", "easypaisa"].includes(order.paymentIntent)) {
      throw new AppError(ErrorCode.CONFLICT, "This order is not waiting for JazzCash or Easypaisa");
    }
    if (["cancelled", "rejected", "expired"].includes(order.status)) {
      throw new AppError(ErrorCode.CONFLICT, "This order can no longer be paid");
    }
    const unpaid = order.totalMinor - (order.paidMinor ?? 0);
    if (unpaid <= 0) throw new AppError(ErrorCode.CONFLICT, "This order is already paid");
    if (order.paymentIntent === "jazzcash" && !this.jazzcashConfigured()) {
      throw new AppError(ErrorCode.CONFLICT, "JazzCash merchant credentials are not configured");
    }
    if (order.paymentIntent === "easypaisa" && !this.easypaisaConfigured()) {
      throw new AppError(ErrorCode.CONFLICT, "Easypaisa merchant credentials are not configured");
    }

    const existing = await PaymentModel.findOne({
      orderId: order._id,
      businessId: order.businessId,
      status: "pending",
      provider: order.paymentIntent,
    });
    const payment =
      existing ??
      (await PaymentModel.create({
        businessId: order.businessId,
        customerId: order.customerId,
        orderId: order._id,
        method: "gateway",
        provider: order.paymentIntent,
        amountMinor: unpaid,
        refundedMinor: 0,
        status: "pending",
        actorId: userId,
        reference: `${order.paymentIntent === "jazzcash" ? "JC" : "EP"}${Date.now()}`.slice(0, 20),
        checkoutToken: randomBytes(24).toString("hex"),
      }));
    if (!payment.checkoutToken) {
      payment.checkoutToken = randomBytes(24).toString("hex");
      await payment.save();
    }
    return {
      paymentId: payment._id.toString(),
      provider: payment.provider,
      amountMinor: payment.amountMinor,
      checkoutToken: payment.checkoutToken,
      checkoutUrl: `${this.env.PUBLIC_API_ORIGIN}/pay/${payment.checkoutToken}`,
    };
  }

  async getCheckout(token: string) {
    const payment = await PaymentModel.findOne({ checkoutToken: token, status: "pending" });
    if (!payment || !payment.orderId) throw new AppError(ErrorCode.NOT_FOUND, "Checkout was not found");
    const order = await CustomerOrderModel.findById(payment.orderId);
    if (!order) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
    const expiry = order.expiresAt ?? new Date(Date.now() + 30 * 60_000);
    if (payment.provider === "jazzcash") {
      if (!this.jazzcashConfigured()) throw new AppError(ErrorCode.CONFLICT, "JazzCash merchant credentials are not configured");
      return {
        provider: "jazzcash",
        amountMinor: payment.amountMinor,
        orderNumber: order.orderNumber,
        ...buildJazzcashForm({
          config: this.jazzcashConfig(),
          txnRefNo: payment.reference ?? payment._id.toString().slice(0, 20),
          amountMinor: payment.amountMinor,
          billReference: order.orderNumber,
          description: `Order ${order.orderNumber}`,
          expiry,
        }),
      };
    }
    if (payment.provider === "easypaisa") {
      if (!this.easypaisaConfigured()) throw new AppError(ErrorCode.CONFLICT, "Easypaisa merchant credentials are not configured");
      return {
        provider: "easypaisa",
        amountMinor: payment.amountMinor,
        orderNumber: order.orderNumber,
        ...buildEasypaisaForm({
          config: this.easypaisaConfig(),
          orderRefNum: payment.reference ?? payment._id.toString().slice(0, 20),
          amountMinor: payment.amountMinor,
          expiry,
        }),
      };
    }
    throw new AppError(ErrorCode.CONFLICT, "This checkout provider is not supported");
  }

  async handleJazzcashReturn(fields: Record<string, string>) {
    if (!this.env.JAZZCASH_INTEGRITY_SALT || !jazzcashHashesMatch(fields, this.env.JAZZCASH_INTEGRITY_SALT)) {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "JazzCash response hash is invalid");
    }
    const txnRefNo = fields.pp_TxnRefNo;
    if (!txnRefNo) throw new AppError(ErrorCode.VALIDATION_ERROR, "JazzCash transaction reference is required");
    const payment = await PaymentModel.findOne({ provider: "jazzcash", reference: txnRefNo });
    if (!payment) throw new AppError(ErrorCode.NOT_FOUND, "Payment was not found");
    if (Number(fields.pp_Amount) !== payment.amountMinor) {
      throw new AppError(ErrorCode.CONFLICT, "JazzCash amount does not match the payment");
    }
    return this.applyGatewayResult(payment._id.toString(), fields.pp_ResponseCode === "000" ? "paid" : "failed", txnRefNo);
  }

  async handleEasypaisaReturn(input: { authToken?: string | undefined; orderRefNum?: string | undefined; status?: string | undefined }) {
    const reference = input.orderRefNum;
    if (!reference) throw new AppError(ErrorCode.VALIDATION_ERROR, "Easypaisa order reference is required");
    const payment = await PaymentModel.findOne({ provider: "easypaisa", reference });
    if (!payment) throw new AppError(ErrorCode.NOT_FOUND, "Payment was not found");
    if (this.env.NODE_ENV === "test" && input.status) {
      return this.applyGatewayResult(payment._id.toString(), input.status.toLowerCase() === "success" ? "paid" : "failed", reference);
    }
    if (!input.authToken) throw new AppError(ErrorCode.VALIDATION_ERROR, "Easypaisa auth token is required");
    const confirmed = await confirmEasypaisaPayment(this.easypaisaConfig(), input.authToken);
    if (confirmed.orderRefNum && confirmed.orderRefNum !== reference) {
      throw new AppError(ErrorCode.CONFLICT, "Easypaisa order reference does not match");
    }
    return this.applyGatewayResult(payment._id.toString(), confirmed.ok ? "paid" : "failed", reference);
  }

  checkoutResultUrl(status: "paid" | "failed") {
    return `${this.env.PUBLIC_API_ORIGIN}/pay/result?status=${status}`;
  }

  private jazzcashConfig() {
    return {
      merchantId: this.env.JAZZCASH_MERCHANT_ID!,
      password: this.env.JAZZCASH_PASSWORD!,
      integritySalt: this.env.JAZZCASH_INTEGRITY_SALT!,
      checkoutUrl: this.env.JAZZCASH_SANDBOX
        ? "https://sandbox.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/"
        : "https://payments.jazzcash.com.pk/CustomerPortal/transactionmanagement/merchantform/",
      returnUrl: `${this.env.PUBLIC_API_ORIGIN}/api/v1/payments/return/jazzcash`,
    };
  }

  private easypaisaConfig() {
    return {
      storeId: this.env.EASYPAISA_STORE_ID!,
      hashKey: this.env.EASYPAISA_HASH_KEY!,
      checkoutUrl: this.env.EASYPAISA_SANDBOX
        ? "https://easypaystg.easypaisa.com.pk/easypay/Index.jsf"
        : "https://easypay.easypaisa.com.pk/easypay/Index.jsf",
      confirmUrl: this.env.EASYPAISA_SANDBOX
        ? "https://easypaystg.easypaisa.com.pk/easypay/Confirm.jsf"
        : "https://easypay.easypaisa.com.pk/easypay/Confirm.jsf",
      returnUrl: `${this.env.PUBLIC_API_ORIGIN}/api/v1/payments/return/easypaisa`,
    };
  }

  private async applyGatewayResult(paymentId: string, status: "paid" | "failed", eventId: string) {
    const existing = await PaymentWebhookEventModel.findOne({ providerEventId: eventId, paymentId });
    if (existing) {
      const payment = await PaymentModel.findById(paymentId);
      return { duplicate: true, payment: payment ? this.toPublic(payment as never) : null };
    }
    const payment = await withTransaction(async (session) => {
      await PaymentWebhookEventModel.create(
        [{ provider: "hosted", providerEventId: eventId, payloadHash: eventId, status: "processed", paymentId }],
        { session },
      );
      const current = await PaymentModel.findById(paymentId).session(session);
      if (!current) throw new AppError(ErrorCode.NOT_FOUND, "Payment was not found");
      if (current.status === "paid" || current.status === "failed") return current;
      if (current.status !== "pending") throw new AppError(ErrorCode.CONFLICT, "This payment cannot be updated");
      if (status === "failed") {
        current.status = "failed";
        await current.save({ session });
        await recordPaymentChange(current as never, session);
        return current;
      }
      current.status = "paid";
      current.confirmedAt = new Date();
      await this.applyPaidPayment(current.businessId.toString(), current.actorId.toString(), current, session);
      await current.save({ session });
      if (current.orderId) {
        const order = await CustomerOrderModel.findById(current.orderId).session(session);
        if (order && order.status === "pending") {
          await this.inventory.disableOrderReservationExpiry(order._id.toString(), session);
          order.status = "confirmed";
          order.set("expiresAt", undefined);
          await order.save({ session });
        }
      }
      await recordPaymentChange(current as never, session);
      return current;
    });
    return { duplicate: false, payment: this.toPublic(payment as never) };
  }

  async confirm(businessId: string, actorId: string, paymentId: string, input: ConfirmPaymentInput) {
    const payment = await withTransaction(async (session) => {
      const current = await PaymentModel.findOne({ _id: paymentId, businessId }).session(session);
      if (!current) throw new AppError(ErrorCode.NOT_FOUND, "Payment was not found");
      if (current.status !== "pending") {
        throw new AppError(ErrorCode.CONFLICT, "Only a pending payment can be confirmed");
      }
      if (current.method === "gateway") {
        throw new AppError(ErrorCode.CONFLICT, "Gateway payments are confirmed only by a verified webhook");
      }
      const target = await this.requireTarget(
        businessId,
        current.customerId.toString(),
        current.orderId?.toString(),
        current.saleId?.toString(),
        session,
      );
      this.assertPayable(target, current.amountMinor);
      if (input.reference) current.reference = input.reference;
      if (input.note) current.note = input.note;
      current.status = "paid";
      current.confirmedAt = new Date();
      await this.applyPaidPayment(businessId, actorId, current, session);
      await current.save({ session });
      await recordPaymentChange(current as never, session);
      return current;
    });
    return this.toPublic(payment as never);
  }

  async refund(businessId: string, actorId: string, input: CreateRefundInput) {
    const requestHash = this.hash(input);
    if (input.idempotencyKey) {
      const existing = await RefundModel.findOne({ businessId, idempotencyKey: input.idempotencyKey });
      if (existing) {
        if (existing.requestHash !== requestHash) {
          throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
        }
        return this.toPublicRefund(existing as never);
      }
    }

    const refund = await withTransaction(async (session) => {
      const payment = await PaymentModel.findOne({ _id: input.paymentId, businessId }).session(session);
      if (!payment) throw new AppError(ErrorCode.NOT_FOUND, "Payment was not found");
      if (!["paid", "partially_refunded"].includes(payment.status)) {
        throw new AppError(ErrorCode.CONFLICT, "Only a paid payment can be refunded");
      }
      const remaining = payment.amountMinor - payment.refundedMinor;
      if (input.amountMinor > remaining) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Refund cannot exceed the remaining paid amount");
      }

      const [created] = await RefundModel.create(
        [
          {
            businessId,
            paymentId: payment._id,
            customerId: payment.customerId,
            ...(payment.orderId ? { orderId: payment.orderId } : {}),
            ...(payment.saleId ? { saleId: payment.saleId } : {}),
            method: input.method,
            amountMinor: input.amountMinor,
            reason: input.reason,
            actorId,
            ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey, requestHash } : {}),
          },
        ],
        { session },
      );
      if (!created) throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create refund");

      payment.refundedMinor += input.amountMinor;
      payment.status = payment.refundedMinor === payment.amountMinor ? "refunded" : "partially_refunded";
      await payment.save({ session });

      await this.customers.postReceivableRefund(
        businessId,
        payment.customerId.toString(),
        input.amountMinor,
        actorId,
        created._id.toString(),
        session,
      );
      if (input.method === "wallet") {
        await this.customers.postWalletPaymentRefund(
          businessId,
          payment.customerId.toString(),
          input.amountMinor,
          actorId,
          created._id.toString(),
          session,
        );
      }
      await this.applyRefundToTarget(businessId, payment, input.amountMinor, session);
      await recordPaymentChange(payment as never, session);
      await this.accounting.post(
        businessId,
        actorId,
        {
          memo: "Payment refund",
          sourceType: "refund",
          sourceId: created._id.toString(),
          eventKey: "create",
          lines: [
            { accountCode: AccountCode.RECEIVABLE, debitMinor: input.amountMinor },
            {
              accountCode: input.method === "wallet" ? AccountCode.WALLET : this.accounting.cashOrBank(input.method),
              creditMinor: input.amountMinor,
            },
          ],
        },
        session,
      );
      return created;
    });

    return this.toPublicRefund(refund as never);
  }

  async listRefunds(businessId: string, paymentId?: string) {
    const filter: Record<string, unknown> = { businessId };
    if (paymentId) filter.paymentId = paymentId;
    const refunds = await RefundModel.find(filter).sort({ createdAt: -1 }).limit(100);
    return refunds.map((refund) => this.toPublicRefund(refund as never));
  }

  async addAttachment(
    businessId: string,
    actorId: string,
    paymentId: string,
    file: { buffer: Buffer; mimetype: string; size: number },
  ) {
    const payment = await PaymentModel.findOne({ _id: paymentId, businessId });
    if (!payment) throw new AppError(ErrorCode.NOT_FOUND, "Payment was not found");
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
    const storageKey = `${businessId}/payments/${paymentId}/${randomUUID()}.${extension}`;
    const stored = await this.storage.put(storageKey, file.buffer, file.mimetype);
    const record = await FileModel.create({
      businessId,
      ownerType: "payment",
      ownerId: payment._id,
      storageKey: stored.key,
      mime: stored.mime,
      size: stored.size,
      checksum: stored.checksum,
      createdBy: actorId,
    });
    return { fileId: record._id.toString(), mime: record.mime, size: record.size };
  }

  async readAttachment(businessId: string, paymentId: string, fileId: string) {
    const payment = await PaymentModel.findOne({ _id: paymentId, businessId });
    if (!payment) throw new AppError(ErrorCode.NOT_FOUND, "Payment was not found");
    const file = await FileModel.findOne({
      _id: fileId,
      businessId,
      ownerType: "payment",
      ownerId: payment._id,
    });
    if (!file) throw new AppError(ErrorCode.NOT_FOUND, "Payment proof was not found");
    return { mime: file.mime, body: await this.storage.read(file.storageKey) };
  }

  async handleWebhook(provider: string, rawBody: Buffer, signature: string | undefined) {
    if (provider !== this.gateway.provider) {
      throw new AppError(ErrorCode.NOT_FOUND, "Payment provider was not found");
    }
    if (!this.gateway.verifyWebhook(rawBody, signature)) {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "Webhook signature is invalid");
    }
    let payload: unknown;
    try {
      payload = JSON.parse(rawBody.toString("utf8"));
    } catch {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Webhook payload is invalid");
    }
    const parsed = sandboxWebhookSchema.safeParse(payload);
    if (!parsed.success) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Webhook payload is invalid");
    }
    const payloadHash = createHash("sha256").update(rawBody).digest("hex");
    const existing = await PaymentWebhookEventModel.findOne({ provider, providerEventId: parsed.data.eventId });
    if (existing) {
      if (existing.payloadHash !== payloadHash) {
        throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Webhook event id was reused with a different payload");
      }
      return { duplicate: true, paymentId: existing.paymentId?.toString() ?? null };
    }

    const payment = await withTransaction(async (session) => {
      await PaymentWebhookEventModel.create(
        [
          {
            provider,
            providerEventId: parsed.data.eventId,
            payloadHash,
            status: "processed",
            paymentId: parsed.data.paymentId,
          },
        ],
        { session },
      );
      const current = await PaymentModel.findById(parsed.data.paymentId).session(session);
      if (!current) throw new AppError(ErrorCode.NOT_FOUND, "Payment was not found");
      if (current.provider !== provider) {
        throw new AppError(ErrorCode.CONFLICT, "Webhook provider does not match the payment");
      }
      if (current.amountMinor !== parsed.data.amountMinor) {
        throw new AppError(ErrorCode.CONFLICT, "Webhook amount does not match the payment");
      }
      if (current.status === "paid" || current.status === "failed") {
        return current;
      }
      if (current.status !== "pending") {
        throw new AppError(ErrorCode.CONFLICT, "This payment cannot be updated from a webhook");
      }
      if (parsed.data.status === "failed") {
        current.status = "failed";
        await current.save({ session });
        await recordPaymentChange(current as never, session);
        return current;
      }
      const target = await this.requireTarget(
        current.businessId.toString(),
        current.customerId.toString(),
        current.orderId?.toString(),
        current.saleId?.toString(),
        session,
      );
      this.assertPayable(target, current.amountMinor);
      current.status = "paid";
      current.confirmedAt = new Date();
      await this.applyPaidPayment(current.businessId.toString(), current.actorId.toString(), current, session);
      await current.save({ session });
      await recordPaymentChange(current as never, session);
      return current;
    });

    return { duplicate: false, payment: this.toPublic(payment as never) };
  }

  private async applyPaidPayment(
    businessId: string,
    actorId: string,
    payment: {
      _id: { toString(): string };
      customerId: { toString(): string };
      orderId?: { toString(): string } | null;
      saleId?: { toString(): string } | null;
      method: string;
      amountMinor: number;
    },
    session: Parameters<CustomerService["postReceivablePayment"]>[6],
  ) {
    if (payment.method === "wallet") {
      await this.customers.postWalletPaymentSpend(
        businessId,
        payment.customerId.toString(),
        payment.amountMinor,
        actorId,
        payment._id.toString(),
        session,
      );
    }
    let prepaid = false;
    if (payment.orderId) {
      const order = await CustomerOrderModel.findOne({ _id: payment.orderId, businessId }).session(session);
      if (!order) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
      prepaid = (order.postedMinor ?? 0) <= (order.paidMinor ?? 0);
      order.paidMinor = (order.paidMinor ?? 0) + payment.amountMinor;
      order.paymentStatus =
        order.paidMinor >= order.totalMinor ? "paid" : this.paymentStatus(order.postedMinor ?? 0, order.paidMinor, order.refundedMinor ?? 0);
      await order.save({ session });
    }
    if (!prepaid) {
      await this.customers.postReceivablePayment(
        businessId,
        payment.customerId.toString(),
        payment.amountMinor,
        actorId,
        payment._id.toString(),
        payment.method === "gateway" ? "other" : (payment.method as "cash" | "bank" | "card" | "wallet" | "other"),
        session,
      );
    }
    if (payment.saleId) {
      const sale = await SaleModel.findOne({ _id: payment.saleId, businessId }).session(session);
      if (!sale) throw new AppError(ErrorCode.NOT_FOUND, "Sale was not found");
      sale.paidMinor += payment.amountMinor;
      sale.creditRemainingMinor = Math.max(0, sale.creditRemainingMinor - payment.amountMinor);
      sale.paymentStatus = sale.creditRemainingMinor === 0 ? "paid" : "partially_paid";
      await sale.save({ session });
    }
    await this.accounting.post(
      businessId,
      actorId,
      {
        memo: "Customer payment",
        sourceType: "payment",
        sourceId: payment._id.toString(),
        eventKey: "paid",
        lines: [
          {
            accountCode: payment.method === "wallet" ? AccountCode.WALLET : this.accounting.cashOrBank(payment.method === "gateway" ? "other" : payment.method),
            debitMinor: payment.amountMinor,
          },
          { accountCode: prepaid ? AccountCode.WALLET : AccountCode.RECEIVABLE, creditMinor: payment.amountMinor },
        ],
      },
      session,
    );
    if (payment.method === "cash") {
      let branchId: string | undefined;
      if (payment.orderId) {
        const order = await CustomerOrderModel.findOne({ _id: payment.orderId, businessId }).session(session);
        branchId = order?.branchId.toString();
      }
      if (payment.saleId) {
        const sale = await SaleModel.findOne({ _id: payment.saleId, businessId }).session(session);
        branchId = sale?.branchId.toString();
      }
      if (branchId) {
        await this.accounting.recordCashIfOpen(
          businessId,
          branchId,
          actorId,
          "in",
          payment.amountMinor,
          "Customer cash payment",
          "payment",
          payment._id.toString(),
          session,
        );
      }
    }
  }

  private async applyRefundToTarget(
    businessId: string,
    payment: {
      orderId?: { toString(): string } | null;
      saleId?: { toString(): string } | null;
    },
    amountMinor: number,
    session: Parameters<CustomerService["postReceivablePayment"]>[6],
  ) {
    if (payment.orderId) {
      const order = await CustomerOrderModel.findOne({ _id: payment.orderId, businessId }).session(session);
      if (!order) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
      order.paidMinor = Math.max(0, (order.paidMinor ?? 0) - amountMinor);
      order.refundedMinor = (order.refundedMinor ?? 0) + amountMinor;
      order.paymentStatus = this.paymentStatus(order.postedMinor ?? 0, order.paidMinor, order.refundedMinor);
      await order.save({ session });
    }
    if (payment.saleId) {
      const sale = await SaleModel.findOne({ _id: payment.saleId, businessId }).session(session);
      if (!sale) throw new AppError(ErrorCode.NOT_FOUND, "Sale was not found");
      sale.paidMinor = Math.max(0, sale.paidMinor - amountMinor);
      sale.creditRemainingMinor += amountMinor;
      sale.refundedMinor += amountMinor;
      sale.paymentStatus = sale.refundedMinor > 0 && sale.paidMinor === 0 ? "refunded" : "partially_paid";
      await sale.save({ session });
    }
  }

  private paymentStatus(postedMinor: number, paidMinor: number, refundedMinor: number) {
    if (refundedMinor > 0 && paidMinor === 0) return "refunded";
    if (refundedMinor > 0) return "partially_refunded";
    if (postedMinor > 0 && paidMinor >= postedMinor) return "paid";
    if (paidMinor > 0) return "partially_paid";
    return "unpaid";
  }

  private async requireTarget(
    businessId: string,
    customerId: string,
    orderId: string | undefined,
    saleId: string | undefined,
    session: Parameters<CustomerService["postReceivablePayment"]>[6],
  ) {
    if (orderId) {
      const order = await CustomerOrderModel.findOne({ _id: orderId, businessId, customerId }).session(session);
      if (!order) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
      return {
        postedMinor: order.postedMinor ?? 0,
        paidMinor: order.paidMinor ?? 0,
      };
    }
    const sale = await SaleModel.findOne({ _id: saleId, businessId, customerId }).session(session);
    if (!sale) throw new AppError(ErrorCode.NOT_FOUND, "Sale was not found");
    return {
      postedMinor: sale.creditMinor,
      paidMinor: sale.creditMinor - sale.creditRemainingMinor,
    };
  }

  private assertPayable(target: { postedMinor: number; paidMinor: number }, amountMinor: number, pendingMinor = 0) {
    const unpaid = target.postedMinor - target.paidMinor - pendingMinor;
    if (unpaid <= 0) {
      throw new AppError(ErrorCode.CONFLICT, "There is no posted unpaid amount to collect");
    }
    if (amountMinor > unpaid) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Payment cannot exceed the unpaid posted amount");
    }
  }

  private async pendingAmount(
    businessId: string,
    orderId: string | undefined,
    saleId: string | undefined,
    session: Parameters<CustomerService["postReceivablePayment"]>[6],
  ) {
    const filter: Record<string, unknown> = { businessId, status: "pending" };
    if (orderId) filter.orderId = orderId;
    if (saleId) filter.saleId = saleId;
    const pending = await PaymentModel.find(filter).session(session);
    return pending.reduce((sum, payment) => sum + payment.amountMinor, 0);
  }

  private async requireCustomer(
    businessId: string,
    customerId: string,
    session: Parameters<CustomerService["postReceivablePayment"]>[6],
  ) {
    const customer = await CustomerProfileModel.findOne({ _id: customerId, businessId, active: true }).session(session);
    if (!customer) throw new AppError(ErrorCode.NOT_FOUND, "Customer was not found");
  }

  private async replayPayment(businessId: string, idempotencyKey: string | undefined, requestHash: string) {
    if (!idempotencyKey) return null;
    const existing = await PaymentModel.findOne({ businessId, idempotencyKey });
    if (!existing) return null;
    if (existing.requestHash !== requestHash) {
      throw new AppError(ErrorCode.IDEMPOTENCY_CONFLICT, "Idempotency key was already used with a different request");
    }
    return this.toPublic(existing as never);
  }

  private hash(input: unknown) {
    return createHash("sha256").update(JSON.stringify(input)).digest("hex");
  }

  private toPublic(payment: {
    _id: { toString(): string };
    businessId: { toString(): string };
    customerId: { toString(): string };
    orderId?: { toString(): string } | null;
    saleId?: { toString(): string } | null;
    method: string;
    provider?: string | null;
    amountMinor: number;
    refundedMinor: number;
    status: string;
    reference?: string | null;
    note?: string | null;
    confirmedAt?: Date | null;
    createdAt?: Date;
  }) {
    return {
      id: payment._id.toString(),
      businessId: payment.businessId.toString(),
      customerId: payment.customerId.toString(),
      orderId: payment.orderId?.toString() ?? null,
      saleId: payment.saleId?.toString() ?? null,
      method: payment.method,
      provider: payment.provider ?? null,
      amountMinor: payment.amountMinor,
      refundedMinor: payment.refundedMinor,
      status: payment.status,
      reference: payment.reference ?? null,
      note: payment.note ?? null,
      confirmedAt: payment.confirmedAt ?? null,
      createdAt: payment.createdAt ?? null,
    };
  }

  private toPublicRefund(refund: {
    _id: { toString(): string };
    paymentId: { toString(): string };
    customerId: { toString(): string };
    orderId?: { toString(): string } | null;
    saleId?: { toString(): string } | null;
    method: string;
    amountMinor: number;
    reason: string;
    createdAt?: Date;
  }) {
    return {
      id: refund._id.toString(),
      paymentId: refund.paymentId.toString(),
      customerId: refund.customerId.toString(),
      orderId: refund.orderId?.toString() ?? null,
      saleId: refund.saleId?.toString() ?? null,
      method: refund.method,
      amountMinor: refund.amountMinor,
      reason: refund.reason,
      createdAt: refund.createdAt ?? null,
    };
  }
}

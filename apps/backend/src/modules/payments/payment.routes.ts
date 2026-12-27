import { Router } from "express";
import multer from "multer";
import {
  ErrorCode,
  Permission,
  confirmPaymentSchema,
  createPaymentIntentSchema,
  createRefundSchema,
  recordPaymentSchema,
} from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { readLimit, readPage } from "../../http/pagination.js";
import { sendData } from "../../http/response.js";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission, requireTenant, requireWritableBusiness } from "../../middleware/tenant.js";
import { validateBody } from "../../middleware/validate.js";
import type { AuthService } from "../auth/auth.service.js";
import type { BusinessService } from "../business/business.service.js";
import type { PaymentService } from "./payment.service.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

export function createPaymentRouter(
  authService: AuthService,
  businessService: BusinessService,
  paymentService: PaymentService,
) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);

  router.get(
    "/payments",
    auth,
    tenant,
    requirePermission(Permission.PAYMENTS_READ),
    asyncHandler(async (req, res) => {
      const orderId = typeof req.query.orderId === "string" ? req.query.orderId : undefined;
      const saleId = typeof req.query.saleId === "string" ? req.query.saleId : undefined;
      const page = readPage(req.query.page);
      const limit = readLimit(req.query.limit);
      const result = await paymentService.list(req.tenant!.businessId, orderId, saleId, page, limit);
      sendData(res, result.payments, { page, limit, total: result.total, sort: "-createdAt" });
    }),
  );

  router.post(
    "/payments",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PAYMENTS_RECORD),
    validateBody(recordPaymentSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await paymentService.record(req.tenant!.businessId, req.auth!.userId, req.body), {}, 201);
    }),
  );

  router.post(
    "/payments/intents",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PAYMENTS_RECORD),
    validateBody(createPaymentIntentSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await paymentService.createIntent(req.tenant!.businessId, req.auth!.userId, req.body), {}, 201);
    }),
  );

  router.get(
    "/payments/:id",
    auth,
    tenant,
    requirePermission(Permission.PAYMENTS_READ),
    asyncHandler(async (req, res) => {
      const paymentId = req.params.id;
      if (!paymentId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Payment id is required");
      sendData(res, await paymentService.get(req.tenant!.businessId, paymentId));
    }),
  );

  router.post(
    "/payments/:id/confirm",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PAYMENTS_RECORD),
    validateBody(confirmPaymentSchema),
    asyncHandler(async (req, res) => {
      const paymentId = req.params.id;
      if (!paymentId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Payment id is required");
      sendData(res, await paymentService.confirm(req.tenant!.businessId, req.auth!.userId, paymentId, req.body));
    }),
  );

  router.post(
    "/payments/:id/attachments",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PAYMENTS_RECORD),
    upload.single("file"),
    asyncHandler(async (req, res) => {
      const paymentId = req.params.id;
      if (!paymentId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Payment id is required");
      if (!req.file) throw new AppError(ErrorCode.VALIDATION_ERROR, "A file is required");
      sendData(
        res,
        await paymentService.addAttachment(req.tenant!.businessId, req.auth!.userId, paymentId, {
          buffer: req.file.buffer,
          mimetype: req.file.mimetype,
          size: req.file.size,
        }),
        {},
        201,
      );
    }),
  );

  router.get(
    "/payments/:id/attachments/:fileId",
    auth,
    tenant,
    requirePermission(Permission.PAYMENTS_READ),
    asyncHandler(async (req, res) => {
      const paymentId = req.params.id;
      const fileId = req.params.fileId;
      if (!paymentId || !fileId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Payment proof id is required");
      const file = await paymentService.readAttachment(req.tenant!.businessId, paymentId, fileId);
      res.setHeader("Content-Type", file.mime);
      res.setHeader("Cache-Control", "private, max-age=300");
      res.send(file.body);
    }),
  );

  router.get(
    "/refunds",
    auth,
    tenant,
    requirePermission(Permission.PAYMENTS_READ),
    asyncHandler(async (req, res) => {
      const paymentId = typeof req.query.paymentId === "string" ? req.query.paymentId : undefined;
      sendData(res, await paymentService.listRefunds(req.tenant!.businessId, paymentId));
    }),
  );

  router.post(
    "/refunds",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PAYMENTS_REFUND),
    validateBody(createRefundSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await paymentService.refund(req.tenant!.businessId, req.auth!.userId, req.body), {}, 201);
    }),
  );

  return router;
}

export function createPaymentWebhookRouter(paymentService: PaymentService) {
  const router = Router();
  router.post(
    "/webhooks/:provider",
    asyncHandler(async (req, res) => {
      const provider = req.params.provider;
      if (!provider) throw new AppError(ErrorCode.VALIDATION_ERROR, "Provider is required");
      const signature = typeof req.header("x-sandbox-signature") === "string" ? req.header("x-sandbox-signature") : undefined;
      const rawBody = req.rawBody ?? Buffer.from(JSON.stringify(req.body ?? {}));
      sendData(res, await paymentService.handleWebhook(provider, rawBody, signature));
    }),
  );
  return router;
}

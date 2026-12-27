import { Router } from "express";
import multer from "multer";
import {
  ErrorCode,
  Permission,
  createPurchaseSchema,
  createSupplierSchema,
  receivePurchaseSchema,
  supplierAdjustmentSchema,
  supplierPaymentSchema,
  supplierReturnSchema,
  updateSupplierSchema,
} from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { sendData } from "../../http/response.js";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import {
  requireAnyPermission,
  requirePermission,
  requireTenant,
  requireWritableBusiness,
} from "../../middleware/tenant.js";
import { validateBody } from "../../middleware/validate.js";
import type { AuthService } from "../auth/auth.service.js";
import type { BusinessService } from "../business/business.service.js";
import type { PurchasingService } from "./purchasing.service.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

export function createPurchasingRouter(
  authService: AuthService,
  businessService: BusinessService,
  purchasingService: PurchasingService,
) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);
  const readPurchases = requireAnyPermission(Permission.PURCHASES_READ, Permission.SUPPLIERS_MANAGE);

  router.get(
    "/suppliers",
    auth,
    tenant,
    readPurchases,
    asyncHandler(async (req, res) => {
      sendData(res, await purchasingService.listSuppliers(req.tenant!.businessId));
    }),
  );
  router.post(
    "/suppliers",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.SUPPLIERS_MANAGE),
    validateBody(createSupplierSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await purchasingService.createSupplier(req.tenant!.businessId, req.auth!.userId, req.body, req.requestId),
        {},
        201,
      );
    }),
  );
  router.get(
    "/suppliers/:id",
    auth,
    tenant,
    readPurchases,
    asyncHandler(async (req, res) => {
      const supplierId = req.params.id;
      if (!supplierId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Supplier id is required");
      sendData(res, await purchasingService.getSupplier(req.tenant!.businessId, supplierId));
    }),
  );
  router.patch(
    "/suppliers/:id",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.SUPPLIERS_MANAGE),
    validateBody(updateSupplierSchema),
    asyncHandler(async (req, res) => {
      const supplierId = req.params.id;
      if (!supplierId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Supplier id is required");
      sendData(res, await purchasingService.updateSupplier(req.tenant!.businessId, supplierId, req.body));
    }),
  );
  router.get(
    "/suppliers/:id/statement",
    auth,
    tenant,
    readPurchases,
    asyncHandler(async (req, res) => {
      const supplierId = req.params.id;
      if (!supplierId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Supplier id is required");
      sendData(res, await purchasingService.statement(req.tenant!.businessId, supplierId));
    }),
  );
  router.post(
    "/suppliers/:id/adjustments",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.SUPPLIERS_MANAGE),
    validateBody(supplierAdjustmentSchema),
    asyncHandler(async (req, res) => {
      const supplierId = req.params.id;
      if (!supplierId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Supplier id is required");
      sendData(
        res,
        await purchasingService.adjustSupplier(
          req.tenant!.businessId,
          req.auth!.userId,
          supplierId,
          req.body,
          req.requestId,
        ),
        {},
        201,
      );
    }),
  );

  router.get(
    "/purchases",
    auth,
    tenant,
    requirePermission(Permission.PURCHASES_READ),
    asyncHandler(async (req, res) => {
      const supplierId = typeof req.query.supplierId === "string" ? req.query.supplierId : undefined;
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      sendData(
        res,
        await purchasingService.listPurchases(req.tenant!.businessId, req.tenant!.allowedBranchIds, supplierId, status),
      );
    }),
  );
  router.post(
    "/purchases",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PURCHASES_MANAGE),
    validateBody(createPurchaseSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await purchasingService.createPurchase(
          req.tenant!.businessId,
          req.auth!.userId,
          req.body,
          req.tenant!.allowedBranchIds,
          req.requestId,
        ),
        {},
        201,
      );
    }),
  );
  router.get(
    "/purchases/:id",
    auth,
    tenant,
    requirePermission(Permission.PURCHASES_READ),
    asyncHandler(async (req, res) => {
      const purchaseId = req.params.id;
      if (!purchaseId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Purchase id is required");
      sendData(
        res,
        await purchasingService.getPurchase(req.tenant!.businessId, purchaseId, req.tenant!.allowedBranchIds),
      );
    }),
  );
  router.post(
    "/purchases/:id/cancel",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PURCHASES_MANAGE),
    asyncHandler(async (req, res) => {
      const purchaseId = req.params.id;
      if (!purchaseId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Purchase id is required");
      sendData(
        res,
        await purchasingService.cancelPurchase(
          req.tenant!.businessId,
          req.auth!.userId,
          purchaseId,
          req.tenant!.allowedBranchIds,
          req.requestId,
        ),
      );
    }),
  );
  router.post(
    "/purchases/:id/receipts",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PURCHASES_RECEIVE),
    validateBody(receivePurchaseSchema),
    asyncHandler(async (req, res) => {
      const purchaseId = req.params.id;
      if (!purchaseId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Purchase id is required");
      sendData(
        res,
        await purchasingService.receive(
          req.tenant!.businessId,
          req.auth!.userId,
          purchaseId,
          req.body,
          req.tenant!.allowedBranchIds,
          req.requestId,
        ),
        {},
        201,
      );
    }),
  );
  router.get(
    "/purchases/:id/attachments",
    auth,
    tenant,
    requirePermission(Permission.PURCHASES_READ),
    asyncHandler(async (req, res) => {
      const purchaseId = req.params.id;
      if (!purchaseId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Purchase id is required");
      sendData(
        res,
        await purchasingService.listAttachments(req.tenant!.businessId, purchaseId, req.tenant!.allowedBranchIds),
      );
    }),
  );
  router.post(
    "/purchases/:id/attachments",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PURCHASES_MANAGE),
    upload.single("file"),
    asyncHandler(async (req, res) => {
      const purchaseId = req.params.id;
      if (!purchaseId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Purchase id is required");
      if (!req.file) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "A file is required");
      }
      sendData(
        res,
        await purchasingService.addAttachment(
          req.tenant!.businessId,
          req.auth!.userId,
          purchaseId,
          req.tenant!.allowedBranchIds,
          { buffer: req.file.buffer, mimetype: req.file.mimetype, size: req.file.size },
        ),
        {},
        201,
      );
    }),
  );
  router.get(
    "/purchases/:id/attachments/:fileId",
    auth,
    tenant,
    requirePermission(Permission.PURCHASES_READ),
    asyncHandler(async (req, res) => {
      const purchaseId = req.params.id;
      const fileId = req.params.fileId;
      if (!purchaseId || !fileId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Attachment id is required");
      const file = await purchasingService.readAttachment(
        req.tenant!.businessId,
        purchaseId,
        fileId,
        req.tenant!.allowedBranchIds,
      );
      res.setHeader("Content-Type", file.mime);
      res.setHeader("Cache-Control", "private, max-age=300");
      res.send(file.body);
    }),
  );

  router.post(
    "/supplier-payments",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PURCHASES_PAY),
    validateBody(supplierPaymentSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await purchasingService.pay(
          req.tenant!.businessId,
          req.auth!.userId,
          req.body,
          req.tenant!.allowedBranchIds,
          req.requestId,
        ),
        {},
        201,
      );
    }),
  );
  router.post(
    "/supplier-returns",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PURCHASES_MANAGE),
    validateBody(supplierReturnSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await purchasingService.returnGoods(
          req.tenant!.businessId,
          req.auth!.userId,
          req.body,
          req.tenant!.allowedBranchIds,
          req.requestId,
        ),
        {},
        201,
      );
    }),
  );

  return router;
}

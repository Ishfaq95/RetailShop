import { Router } from "express";
import multer from "multer";
import {
  ErrorCode,
  Permission,
  assignDeliverySchema,
  completeDeliverySchema,
  createDeliverySchema,
  failDeliverySchema,
  returnDeliverySchema,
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
import type { DeliveryService } from "./delivery.service.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

export function createDeliveryRouter(
  authService: AuthService,
  businessService: BusinessService,
  deliveryService: DeliveryService,
) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);
  const readJobs = requireAnyPermission(
    Permission.DELIVERY_READ,
    Permission.DELIVERY_MANAGE,
    Permission.DELIVERY_UPDATE_ASSIGNED,
  );
  const updateJobs = requireAnyPermission(Permission.DELIVERY_MANAGE, Permission.DELIVERY_UPDATE_ASSIGNED);

  router.get(
    "/deliveries",
    auth,
    tenant,
    readJobs,
    asyncHandler(async (req, res) => {
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      sendData(
        res,
        await deliveryService.list(
          req.tenant!.businessId,
          { membershipId: req.tenant!.membershipId, permissions: req.tenant!.permissions },
          req.tenant!.allowedBranchIds,
          status,
          branchId,
        ),
      );
    }),
  );

  router.post(
    "/deliveries",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.DELIVERY_MANAGE),
    validateBody(createDeliverySchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await deliveryService.create(
          req.tenant!.businessId,
          req.auth!.userId,
          req.tenant!.allowedBranchIds,
          req.body,
        ),
        {},
        201,
      );
    }),
  );

  router.get(
    "/deliveries/assignees",
    auth,
    tenant,
    requirePermission(Permission.DELIVERY_MANAGE),
    asyncHandler(async (req, res) => {
      sendData(res, await deliveryService.listAssignees(req.tenant!.businessId));
    }),
  );

  router.get(
    "/deliveries/:id",
    auth,
    tenant,
    readJobs,
    asyncHandler(async (req, res) => {
      const deliveryId = req.params.id;
      if (!deliveryId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Delivery id is required");
      sendData(
        res,
        await deliveryService.get(
          req.tenant!.businessId,
          deliveryId,
          { membershipId: req.tenant!.membershipId, permissions: req.tenant!.permissions },
          req.tenant!.allowedBranchIds,
        ),
      );
    }),
  );

  router.post(
    "/deliveries/:id/assign",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.DELIVERY_MANAGE),
    validateBody(assignDeliverySchema),
    asyncHandler(async (req, res) => {
      const deliveryId = req.params.id;
      if (!deliveryId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Delivery id is required");
      sendData(
        res,
        await deliveryService.assign(
          req.tenant!.businessId,
          req.auth!.userId,
          req.tenant!.allowedBranchIds,
          deliveryId,
          req.body,
        ),
      );
    }),
  );

  router.post(
    "/deliveries/:id/complete",
    auth,
    tenant,
    requireWritableBusiness,
    updateJobs,
    validateBody(completeDeliverySchema),
    asyncHandler(async (req, res) => {
      const deliveryId = req.params.id;
      if (!deliveryId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Delivery id is required");
      sendData(
        res,
        await deliveryService.complete(
          req.tenant!.businessId,
          {
            userId: req.auth!.userId,
            membershipId: req.tenant!.membershipId,
            permissions: req.tenant!.permissions,
          },
          req.tenant!.allowedBranchIds,
          deliveryId,
          req.body,
        ),
      );
    }),
  );

  router.post(
    "/deliveries/:id/fail",
    auth,
    tenant,
    requireWritableBusiness,
    updateJobs,
    validateBody(failDeliverySchema),
    asyncHandler(async (req, res) => {
      const deliveryId = req.params.id;
      if (!deliveryId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Delivery id is required");
      sendData(
        res,
        await deliveryService.fail(
          req.tenant!.businessId,
          {
            userId: req.auth!.userId,
            membershipId: req.tenant!.membershipId,
            permissions: req.tenant!.permissions,
          },
          req.tenant!.allowedBranchIds,
          deliveryId,
          req.body,
        ),
      );
    }),
  );

  router.post(
    "/deliveries/:id/return",
    auth,
    tenant,
    requireWritableBusiness,
    updateJobs,
    validateBody(returnDeliverySchema),
    asyncHandler(async (req, res) => {
      const deliveryId = req.params.id;
      if (!deliveryId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Delivery id is required");
      sendData(
        res,
        await deliveryService.returnToShop(
          req.tenant!.businessId,
          {
            userId: req.auth!.userId,
            membershipId: req.tenant!.membershipId,
            permissions: req.tenant!.permissions,
          },
          req.tenant!.allowedBranchIds,
          deliveryId,
          req.body,
        ),
      );
    }),
  );

  router.post(
    "/deliveries/:id/proof",
    auth,
    tenant,
    requireWritableBusiness,
    updateJobs,
    upload.single("file"),
    asyncHandler(async (req, res) => {
      const deliveryId = req.params.id;
      if (!deliveryId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Delivery id is required");
      if (!req.file) throw new AppError(ErrorCode.VALIDATION_ERROR, "A proof image is required");
      sendData(
        res,
        await deliveryService.addProof(
          req.tenant!.businessId,
          {
            userId: req.auth!.userId,
            membershipId: req.tenant!.membershipId,
            permissions: req.tenant!.permissions,
          },
          req.tenant!.allowedBranchIds,
          deliveryId,
          { buffer: req.file.buffer, mimetype: req.file.mimetype, size: req.file.size },
        ),
        {},
        201,
      );
    }),
  );

  router.get(
    "/deliveries/:id/proof/:fileId",
    auth,
    tenant,
    readJobs,
    asyncHandler(async (req, res) => {
      const deliveryId = req.params.id;
      const fileId = req.params.fileId;
      if (!deliveryId || !fileId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Proof id is required");
      const file = await deliveryService.readProof(
        req.tenant!.businessId,
        { membershipId: req.tenant!.membershipId, permissions: req.tenant!.permissions },
        req.tenant!.allowedBranchIds,
        deliveryId,
        fileId,
      );
      res.setHeader("Content-Type", file.mime);
      res.setHeader("Cache-Control", "private, max-age=300");
      res.send(file.body);
    }),
  );

  return router;
}

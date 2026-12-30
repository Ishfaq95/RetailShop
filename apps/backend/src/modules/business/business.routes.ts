import { Router } from "express";
import {
  ErrorCode,
  Permission,
  createBranchSchema,
  onboardBusinessSchema,
  switchBusinessSchema,
  updateBranchSchema,
  updateBusinessSettingsSchema,
} from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { readLimit, readPage } from "../../http/pagination.js";
import { sendData } from "../../http/response.js";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import {
  requireBranchAccess,
  requirePermission,
  requirePlatformAdmin,
  requireTenant,
  requireWritableBusiness,
} from "../../middleware/tenant.js";
import { validateBody } from "../../middleware/validate.js";
import type { AuthService } from "../auth/auth.service.js";
import type { PaymentService } from "../payments/payment.service.js";
import type { BusinessService } from "./business.service.js";

export function createBusinessRouter(authService: AuthService, businessService: BusinessService) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);

  router.post(
    "/businesses",
    auth,
    validateBody(onboardBusinessSchema),
    asyncHandler(async (req, res) => {
      const result = await businessService.onboard(
        req.auth!.userId,
        req.auth!.sessionId,
        req.body,
        req.requestId,
      );
      sendData(res, result, {}, 201);
    }),
  );

  router.get(
    "/businesses/current",
    auth,
    tenant,
    requirePermission(Permission.BUSINESS_SETTINGS_READ),
    asyncHandler(async (req, res) => {
      sendData(res, await businessService.getCurrent(req.tenant!.businessId));
    }),
  );

  router.patch(
    "/businesses/current/settings",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.BUSINESS_SETTINGS_UPDATE),
    validateBody(updateBusinessSettingsSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await businessService.updateSettings(req.tenant!.businessId, req.body));
    }),
  );

  router.post(
    "/businesses/current/switch",
    auth,
    validateBody(switchBusinessSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await businessService.switchBusiness(req.auth!.userId, req.auth!.sessionId, req.body.businessId));
    }),
  );

  router.get(
    "/branches",
    auth,
    tenant,
    requirePermission(Permission.BUSINESS_SETTINGS_READ),
    asyncHandler(async (req, res) => {
      sendData(res, await businessService.listBranches(req.tenant!.businessId));
    }),
  );

  router.post(
    "/branches",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.BUSINESS_BRANCHES_MANAGE),
    validateBody(createBranchSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await businessService.createBranch(req.tenant!.businessId, req.body), {}, 201);
    }),
  );

  router.patch(
    "/branches/:id",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.BUSINESS_BRANCHES_MANAGE),
    requireBranchAccess((req) => req.params.id),
    validateBody(updateBranchSchema),
    asyncHandler(async (req, res) => {
      const branchId = req.params.id;
      if (!branchId) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Branch id is required");
      }
      sendData(res, await businessService.updateBranch(req.tenant!.businessId, branchId, req.body));
    }),
  );

  return router;
}

export function createPublicShopRouter(businessService: BusinessService, paymentService: PaymentService) {
  const router = Router();
  router.get(
    "/shops",
    asyncHandler(async (req, res) => {
      const page = readPage(req.query.page);
      const limit = readLimit(req.query.limit);
      const q = typeof req.query.q === "string" ? req.query.q : undefined;
      const result = await businessService.listPublicShops({
        page,
        limit,
        ...(q ? { q } : {}),
      });
      sendData(res, result.shops, { page, limit, total: result.total, sort: "name" });
    }),
  );
  router.get(
    "/shops/:slug",
    asyncHandler(async (req, res) => {
      const slug = req.params.slug;
      if (!slug) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Shop slug is required");
      }
      const shop = await businessService.getPublicShop(slug);
      sendData(res, {
        ...shop,
        payments: {
          jazzcash: paymentService.jazzcashConfigured(),
          easypaisa: paymentService.easypaisaConfigured(),
        },
      });
    }),
  );
  return router;
}

export function createPlatformRouter(authService: AuthService, businessService: BusinessService) {
  const router = Router();
  router.get(
    "/businesses",
    requireAuth(authService),
    requirePlatformAdmin,
    asyncHandler(async (_req, res) => {
      sendData(res, await businessService.listPlatformBusinesses());
    }),
  );
  router.post(
    "/businesses/:id/suspend",
    requireAuth(authService),
    requirePlatformAdmin,
    asyncHandler(async (req, res) => {
      const businessId = req.params.id;
      if (!businessId) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Business id is required");
      }
      sendData(res, await businessService.suspendBusiness(req.auth!.userId, businessId, req.requestId));
    }),
  );
  return router;
}

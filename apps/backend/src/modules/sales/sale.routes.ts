import { Router } from "express";
import {
  ErrorCode,
  Permission,
  cancelSaleSchema,
  createPosSaleSchema,
  createSaleReturnSchema,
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
import type { SaleService } from "./sale.service.js";

export function createSaleRouter(authService: AuthService, businessService: BusinessService, saleService: SaleService) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);

  router.post(
    "/pos/sales",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.POS_SELL),
    validateBody(createPosSaleSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await saleService.createPosSale(
          req.tenant!.businessId,
          req.auth!.userId,
          req.tenant!.allowedBranchIds,
          req.body,
          req.requestId,
        ),
        {},
        201,
      );
    }),
  );

  router.get(
    "/sales",
    auth,
    tenant,
    requirePermission(Permission.SALES_READ),
    asyncHandler(async (req, res) => {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const page = readPage(req.query.page);
      const limit = readLimit(req.query.limit);
      const result = await saleService.list(req.tenant!.businessId, req.tenant!.allowedBranchIds, branchId, page, limit);
      sendData(res, result.sales, { page, limit, total: result.total, sort: "-createdAt" });
    }),
  );

  router.get(
    "/sales/:id",
    auth,
    tenant,
    requirePermission(Permission.SALES_READ),
    asyncHandler(async (req, res) => {
      const saleId = req.params.id;
      if (!saleId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Sale id is required");
      sendData(res, await saleService.get(req.tenant!.businessId, saleId, req.tenant!.allowedBranchIds));
    }),
  );

  router.post(
    "/sales/:id/returns",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.SALES_RETURN),
    validateBody(createSaleReturnSchema),
    asyncHandler(async (req, res) => {
      const saleId = req.params.id;
      if (!saleId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Sale id is required");
      sendData(
        res,
        await saleService.returnSale(
          req.tenant!.businessId,
          req.auth!.userId,
          req.tenant!.allowedBranchIds,
          saleId,
          req.body,
          req.requestId,
        ),
        {},
        201,
      );
    }),
  );

  router.post(
    "/sales/:id/cancel",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.SALES_RETURN),
    validateBody(cancelSaleSchema),
    asyncHandler(async (req, res) => {
      const saleId = req.params.id;
      if (!saleId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Sale id is required");
      sendData(
        res,
        await saleService.cancelSale(
          req.tenant!.businessId,
          req.auth!.userId,
          req.tenant!.allowedBranchIds,
          saleId,
          req.body,
          req.requestId,
        ),
      );
    }),
  );

  return router;
}

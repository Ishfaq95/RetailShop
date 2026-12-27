import { Router } from "express";
import { ErrorCode, Permission } from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { sendData } from "../../http/response.js";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission, requireTenant } from "../../middleware/tenant.js";
import type { AuthService } from "../auth/auth.service.js";
import type { BusinessService } from "../business/business.service.js";
import type { ReportFilters, ReportService } from "./report.service.js";

function readFilters(query: Record<string, unknown>): ReportFilters {
  const read = (key: string) => (typeof query[key] === "string" ? query[key] : undefined);
  const filters: ReportFilters = {};
  const from = read("from");
  const to = read("to");
  const branchId = read("branchId");
  const productId = read("productId");
  const categoryId = read("categoryId");
  const customerId = read("customerId");
  const supplierId = read("supplierId");
  const paymentMethod = read("paymentMethod");
  if (from) filters.from = from;
  if (to) filters.to = to;
  if (branchId) filters.branchId = branchId;
  if (productId) filters.productId = productId;
  if (categoryId) filters.categoryId = categoryId;
  if (customerId) filters.customerId = customerId;
  if (supplierId) filters.supplierId = supplierId;
  if (paymentMethod) filters.paymentMethod = paymentMethod;
  return filters;
}

export function createReportRouter(
  authService: AuthService,
  businessService: BusinessService,
  reportService: ReportService,
) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);

  router.get(
    "/access",
    auth,
    tenant,
    asyncHandler(async (req, res) => {
      sendData(res, req.tenant);
    }),
  );

  router.get(
    "/dashboard",
    auth,
    tenant,
    asyncHandler(async (req, res) => {
      sendData(res, await reportService.dashboard(req.tenant!));
    }),
  );

  router.get(
    "/audit",
    auth,
    tenant,
    requirePermission(Permission.AUDIT_READ),
    asyncHandler(async (req, res) => {
      sendData(res, await reportService.listAudit(req.tenant!.businessId));
    }),
  );

  router.get(
    "/reports/:reportKey",
    auth,
    tenant,
    asyncHandler(async (req, res) => {
      const reportKey = req.params.reportKey;
      if (!reportKey) throw new AppError(ErrorCode.VALIDATION_ERROR, "Report key is required");
      sendData(res, await reportService.run(req.tenant!, reportKey, readFilters(req.query as Record<string, unknown>)));
    }),
  );

  return router;
}

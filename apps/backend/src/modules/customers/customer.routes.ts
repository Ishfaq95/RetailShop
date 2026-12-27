import { Router } from "express";
import {
  ErrorCode,
  Permission,
  createCustomerSchema,
  customerAdjustmentSchema,
  customerChargeSchema,
  customerPaymentSchema,
  updateCustomerSchema,
  walletAdjustmentSchema,
  walletSpendSchema,
  walletTopupSchema,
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
import type { CustomerService } from "./customer.service.js";

export function createCustomerRouter(authService: AuthService, businessService: BusinessService, customerService: CustomerService) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);

  router.get(
    "/customers",
    auth,
    tenant,
    requirePermission(Permission.CUSTOMERS_READ),
    asyncHandler(async (req, res) => {
      const page = readPage(req.query.page);
      const limit = readLimit(req.query.limit);
      const result = await customerService.list(req.tenant!.businessId, page, limit);
      sendData(res, result.customers, { page, limit, total: result.total, sort: "name" });
    }),
  );
  router.post(
    "/customers",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CUSTOMERS_MANAGE),
    validateBody(createCustomerSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await customerService.create(req.tenant!.businessId, req.auth!.userId, req.body, req.requestId),
        {},
        201,
      );
    }),
  );
  router.get(
    "/customers/:id",
    auth,
    tenant,
    requirePermission(Permission.CUSTOMERS_READ),
    asyncHandler(async (req, res) => {
      const customerId = req.params.id;
      if (!customerId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Customer id is required");
      sendData(res, await customerService.get(req.tenant!.businessId, customerId));
    }),
  );
  router.patch(
    "/customers/:id",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CUSTOMERS_MANAGE),
    validateBody(updateCustomerSchema),
    asyncHandler(async (req, res) => {
      const customerId = req.params.id;
      if (!customerId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Customer id is required");
      sendData(res, await customerService.update(req.tenant!.businessId, customerId, req.body));
    }),
  );
  router.get(
    "/customers/:id/statement",
    auth,
    tenant,
    requirePermission(Permission.CUSTOMERS_READ),
    asyncHandler(async (req, res) => {
      const customerId = req.params.id;
      if (!customerId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Customer id is required");
      sendData(res, await customerService.statement(req.tenant!.businessId, customerId));
    }),
  );
  router.get(
    "/customers/:id/wallet",
    auth,
    tenant,
    requirePermission(Permission.WALLET_READ),
    asyncHandler(async (req, res) => {
      const customerId = req.params.id;
      if (!customerId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Customer id is required");
      sendData(res, await customerService.wallet(req.tenant!.businessId, customerId));
    }),
  );
  router.post(
    "/customers/:id/charges",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CUSTOMERS_MANAGE),
    validateBody(customerChargeSchema),
    asyncHandler(async (req, res) => {
      const customerId = req.params.id;
      if (!customerId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Customer id is required");
      sendData(
        res,
        await customerService.charge(req.tenant!.businessId, req.auth!.userId, customerId, req.body, req.requestId),
        {},
        201,
      );
    }),
  );
  router.post(
    "/customers/:id/payments",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PAYMENTS_RECORD),
    validateBody(customerPaymentSchema),
    asyncHandler(async (req, res) => {
      const customerId = req.params.id;
      if (!customerId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Customer id is required");
      sendData(
        res,
        await customerService.payReceivable(
          req.tenant!.businessId,
          req.auth!.userId,
          customerId,
          req.body,
          req.requestId,
        ),
        {},
        201,
      );
    }),
  );
  router.post(
    "/customers/:id/adjustments",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CUSTOMERS_MANAGE),
    validateBody(customerAdjustmentSchema),
    asyncHandler(async (req, res) => {
      const customerId = req.params.id;
      if (!customerId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Customer id is required");
      sendData(
        res,
        await customerService.adjustReceivable(
          req.tenant!.businessId,
          req.auth!.userId,
          customerId,
          req.body,
          req.requestId,
        ),
        {},
        201,
      );
    }),
  );

  router.post(
    "/wallets/topups",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.WALLET_TOPUP),
    validateBody(walletTopupSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await customerService.topUp(req.tenant!.businessId, req.auth!.userId, req.body, req.requestId), {}, 201);
    }),
  );
  router.post(
    "/wallets/adjustments",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.WALLET_ADJUST),
    validateBody(walletAdjustmentSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await customerService.adjustWallet(req.tenant!.businessId, req.auth!.userId, req.body, req.requestId),
        {},
        201,
      );
    }),
  );
  router.post(
    "/wallets/spends",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PAYMENTS_RECORD),
    validateBody(walletSpendSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await customerService.spend(req.tenant!.businessId, req.auth!.userId, req.body, req.requestId), {}, 201);
    }),
  );

  return router;
}

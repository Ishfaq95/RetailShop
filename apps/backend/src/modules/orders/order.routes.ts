import { Router } from "express";
import {
  ErrorCode,
  Permission,
  cancelOrderSchema,
  confirmOrderSchema,
  fulfilOrderSchema,
  rejectOrderSchema,
  submitCustomerOrderSchema,
  updateOrderStatusSchema,
  upsertCartSchema,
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
import type { CustomerService } from "../customers/customer.service.js";
import type { DeliveryService } from "../delivery/delivery.service.js";
import type { PaymentService } from "../payments/payment.service.js";
import { loadAuthUser, type OrderService } from "./order.service.js";

export function createCustomerOrderRouter(
  authService: AuthService,
  orderService: OrderService,
  customerService: CustomerService,
  paymentService: PaymentService,
) {
  const router = Router();
  const auth = requireAuth(authService);

  router.get(
    "/customer/carts/:businessId",
    auth,
    asyncHandler(async (req, res) => {
      const businessId = req.params.businessId;
      if (!businessId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Business id is required");
      sendData(res, await orderService.getCart(req.auth!.userId, businessId));
    }),
  );

  router.put(
    "/customer/carts/:businessId",
    auth,
    validateBody(upsertCartSchema),
    asyncHandler(async (req, res) => {
      const businessId = req.params.businessId;
      if (!businessId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Business id is required");
      sendData(res, await orderService.upsertCart(req.auth!.userId, businessId, req.body));
    }),
  );

  router.post(
    "/customer/orders",
    auth,
    validateBody(submitCustomerOrderSchema),
    asyncHandler(async (req, res) => {
      if (req.body.paymentIntent === "jazzcash" && !paymentService.jazzcashConfigured()) {
        throw new AppError(ErrorCode.CONFLICT, "JazzCash merchant credentials are not configured");
      }
      if (req.body.paymentIntent === "easypaisa" && !paymentService.easypaisaConfigured()) {
        throw new AppError(ErrorCode.CONFLICT, "Easypaisa merchant credentials are not configured");
      }
      const user = await loadAuthUser(req.auth!.userId);
      sendData(res, await orderService.submit(req.auth!.userId, user, req.body), {}, 201);
    }),
  );

  router.get(
    "/customer/orders",
    auth,
    asyncHandler(async (req, res) => {
      const page = readPage(req.query.page);
      const limit = readLimit(req.query.limit);
      const result = await orderService.listMine(req.auth!.userId, page, limit);
      sendData(res, result.orders, { page, limit, total: result.total, sort: "-createdAt" });
    }),
  );

  router.get(
    "/customer/orders/:id",
    auth,
    asyncHandler(async (req, res) => {
      const orderId = req.params.id;
      if (!orderId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Order id is required");
      sendData(res, await orderService.getMine(req.auth!.userId, orderId));
    }),
  );

  router.get(
    "/customer/accounts",
    auth,
    asyncHandler(async (req, res) => {
      sendData(res, await customerService.listLinkedAccounts(req.auth!.userId));
    }),
  );

  router.get(
    "/customer/businesses/:businessId/account",
    auth,
    asyncHandler(async (req, res) => {
      const businessId = req.params.businessId;
      if (!businessId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Business id is required");
      const user = await loadAuthUser(req.auth!.userId);
      sendData(res, await customerService.ensureLinkedProfile(businessId, user));
    }),
  );

  return router;
}

export function createStaffOrderRouter(
  authService: AuthService,
  businessService: BusinessService,
  orderService: OrderService,
  deliveryService: DeliveryService,
) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);

  router.get(
    "/orders",
    auth,
    tenant,
    requirePermission(Permission.ORDERS_READ),
    asyncHandler(async (req, res) => {
      const status = typeof req.query.status === "string" ? req.query.status : undefined;
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const page = readPage(req.query.page);
      const limit = readLimit(req.query.limit);
      const result = await orderService.listStaff(
        req.tenant!.businessId,
        req.tenant!.allowedBranchIds,
        status,
        branchId,
        page,
        limit,
      );
      sendData(res, result.orders, { page, limit, total: result.total, sort: "-createdAt" });
    }),
  );

  router.get(
    "/orders/:id",
    auth,
    tenant,
    requirePermission(Permission.ORDERS_READ),
    asyncHandler(async (req, res) => {
      const orderId = req.params.id;
      if (!orderId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Order id is required");
      sendData(res, await orderService.getStaff(req.tenant!.businessId, orderId, req.tenant!.allowedBranchIds));
    }),
  );

  router.post(
    "/orders/:id/confirm",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.ORDERS_MANAGE),
    validateBody(confirmOrderSchema),
    asyncHandler(async (req, res) => {
      const orderId = req.params.id;
      if (!orderId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Order id is required");
      const order = await orderService.confirm(
        req.tenant!.businessId,
        req.auth!.userId,
        req.tenant!.allowedBranchIds,
        orderId,
        req.body,
      );
      await deliveryService.ensureForOrder(
        req.tenant!.businessId,
        req.auth!.userId,
        req.tenant!.allowedBranchIds,
        orderId,
      );
      sendData(res, order);
    }),
  );

  router.post(
    "/orders/:id/reject",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.ORDERS_MANAGE),
    validateBody(rejectOrderSchema),
    asyncHandler(async (req, res) => {
      const orderId = req.params.id;
      if (!orderId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Order id is required");
      const order = await orderService.reject(
        req.tenant!.businessId,
        req.auth!.userId,
        req.tenant!.allowedBranchIds,
        orderId,
        req.body,
      );
      await deliveryService.cancelForOrder(req.tenant!.businessId, req.auth!.userId, orderId, req.body.reason);
      sendData(res, order);
    }),
  );

  router.post(
    "/orders/:id/status",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.ORDERS_MANAGE),
    validateBody(updateOrderStatusSchema),
    asyncHandler(async (req, res) => {
      const orderId = req.params.id;
      if (!orderId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Order id is required");
      if (req.body.status === "out_for_delivery") {
        await deliveryService.requireAssigned(req.tenant!.businessId, orderId);
      }
      const order = await orderService.updateStatus(
        req.tenant!.businessId,
        req.auth!.userId,
        req.tenant!.allowedBranchIds,
        orderId,
        req.body,
      );
      await deliveryService.syncOrderStatus(req.tenant!.businessId, req.auth!.userId, orderId, order.status);
      sendData(res, order);
    }),
  );

  router.post(
    "/orders/:id/fulfil",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.ORDERS_FULFIL),
    validateBody(fulfilOrderSchema),
    asyncHandler(async (req, res) => {
      const orderId = req.params.id;
      if (!orderId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Order id is required");
      const order = await orderService.fulfil(
        req.tenant!.businessId,
        req.auth!.userId,
        req.tenant!.allowedBranchIds,
        orderId,
        req.body,
      );
      await deliveryService.syncFulfilment(req.tenant!.businessId, req.auth!.userId, orderId, order.status);
      sendData(res, order);
    }),
  );

  router.post(
    "/orders/:id/cancel",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.ORDERS_MANAGE),
    validateBody(cancelOrderSchema),
    asyncHandler(async (req, res) => {
      const orderId = req.params.id;
      if (!orderId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Order id is required");
      const order = await orderService.cancel(
        req.tenant!.businessId,
        req.auth!.userId,
        req.tenant!.allowedBranchIds,
        orderId,
        req.body,
      );
      await deliveryService.cancelForOrder(req.tenant!.businessId, req.auth!.userId, orderId, req.body.reason);
      sendData(res, order);
    }),
  );

  return router;
}

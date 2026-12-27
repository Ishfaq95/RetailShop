import { Router } from "express";
import {
  ErrorCode,
  Permission,
  adjustStockSchema,
  consumeReservationSchema,
  createReservationSchema,
  stockCountSchema,
  stockTransferSchema,
} from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { sendData } from "../../http/response.js";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission, requireTenant, requireWritableBusiness } from "../../middleware/tenant.js";
import { validateBody } from "../../middleware/validate.js";
import type { AuthService } from "../auth/auth.service.js";
import type { BusinessService } from "../business/business.service.js";
import type { InventoryService } from "./inventory.service.js";
import type { OrderService } from "../orders/order.service.js";

export function createInventoryRouter(
  authService: AuthService,
  businessService: BusinessService,
  inventoryService: InventoryService,
  orderService: OrderService,
) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);

  router.get(
    "/inventory/balances",
    auth,
    tenant,
    requirePermission(Permission.INVENTORY_READ),
    asyncHandler(async (req, res) => {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      sendData(
        res,
        await inventoryService.listBalances(req.tenant!.businessId, req.tenant!.allowedBranchIds, branchId),
      );
    }),
  );

  router.get(
    "/inventory/movements",
    auth,
    tenant,
    requirePermission(Permission.INVENTORY_READ),
    asyncHandler(async (req, res) => {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      const variantId = typeof req.query.variantId === "string" ? req.query.variantId : undefined;
      sendData(
        res,
        await inventoryService.listMovements(
          req.tenant!.businessId,
          req.tenant!.allowedBranchIds,
          branchId,
          variantId,
        ),
      );
    }),
  );

  router.post(
    "/inventory/adjustments",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.INVENTORY_ADJUST),
    validateBody(adjustStockSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await inventoryService.adjust(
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
    "/inventory/counts",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.INVENTORY_COUNT),
    validateBody(stockCountSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await inventoryService.postCount(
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
    "/inventory/transfers",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.INVENTORY_TRANSFER),
    validateBody(stockTransferSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await inventoryService.transfer(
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
    "/inventory/reservations",
    auth,
    tenant,
    requirePermission(Permission.INVENTORY_READ),
    asyncHandler(async (req, res) => {
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      sendData(
        res,
        await inventoryService.listReservations(req.tenant!.businessId, req.tenant!.allowedBranchIds, branchId),
      );
    }),
  );

  router.post(
    "/inventory/reservations",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.INVENTORY_ADJUST),
    validateBody(createReservationSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await inventoryService.reserve(
          req.tenant!.businessId,
          req.auth!.userId,
          req.body,
          req.tenant!.allowedBranchIds,
        ),
        {},
        201,
      );
    }),
  );

  router.post(
    "/inventory/reservations/expire",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.INVENTORY_ADJUST),
    asyncHandler(async (req, res) => {
      const reservations = await inventoryService.expireDueReservations(req.tenant!.businessId);
      const orders = await orderService.expirePendingOrders(req.tenant!.businessId);
      sendData(res, { ...reservations, ordersExpired: orders.expired });
    }),
  );

  router.post(
    "/inventory/reservations/:id/release",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.INVENTORY_ADJUST),
    asyncHandler(async (req, res) => {
      const reservationId = req.params.id;
      if (!reservationId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Reservation id is required");
      sendData(
        res,
        await inventoryService.releaseReservation(
          req.tenant!.businessId,
          req.auth!.userId,
          reservationId,
          req.tenant!.allowedBranchIds,
        ),
      );
    }),
  );

  router.post(
    "/inventory/reservations/:id/consume",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.INVENTORY_ADJUST),
    validateBody(consumeReservationSchema),
    asyncHandler(async (req, res) => {
      const reservationId = req.params.id;
      if (!reservationId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Reservation id is required");
      sendData(
        res,
        await inventoryService.consumeReservation(
          req.tenant!.businessId,
          req.auth!.userId,
          reservationId,
          req.body,
          req.tenant!.allowedBranchIds,
        ),
      );
    }),
  );

  return router;
}

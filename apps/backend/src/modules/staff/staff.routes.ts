import { Router } from "express";
import {
  ErrorCode,
  Permission,
  acceptStaffInviteSchema,
  createRoleSchema,
  inviteStaffSchema,
  updateRoleSchema,
  updateStaffSchema,
} from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { sendData } from "../../http/response.js";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission, requireTenant, requireWritableBusiness } from "../../middleware/tenant.js";
import { validateBody } from "../../middleware/validate.js";
import type { AuthService } from "../auth/auth.service.js";
import type { BusinessService } from "../business/business.service.js";
import type { RoleService } from "./role.service.js";
import type { StaffService } from "./staff.service.js";

export function createStaffRouter(
  authService: AuthService,
  businessService: BusinessService,
  staffService: StaffService,
  roleService: RoleService,
) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);

  router.get(
    "/staff",
    auth,
    tenant,
    requirePermission(Permission.STAFF_READ),
    asyncHandler(async (req, res) => {
      sendData(res, await staffService.list(req.tenant!.businessId));
    }),
  );

  router.post(
    "/staff",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.STAFF_MANAGE),
    validateBody(inviteStaffSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await staffService.invite(req.tenant!.businessId, req.auth!.userId, req.body, req.requestId),
        {},
        201,
      );
    }),
  );

  router.post(
    "/staff/accept",
    validateBody(acceptStaffInviteSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await staffService.accept(req.body));
    }),
  );

  router.patch(
    "/staff/:membershipId",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.STAFF_MANAGE),
    validateBody(updateStaffSchema),
    asyncHandler(async (req, res) => {
      const membershipId = req.params.membershipId;
      if (!membershipId) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Membership id is required");
      }
      sendData(
        res,
        await staffService.update(req.tenant!.businessId, membershipId, req.auth!.userId, req.body, req.requestId),
      );
    }),
  );

  router.get(
    "/roles",
    auth,
    tenant,
    requirePermission(Permission.STAFF_READ),
    asyncHandler(async (req, res) => {
      sendData(res, await roleService.list(req.tenant!.businessId));
    }),
  );

  router.post(
    "/roles",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.ROLES_MANAGE),
    validateBody(createRoleSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await roleService.create(req.tenant!.businessId, req.body), {}, 201);
    }),
  );

  router.patch(
    "/roles/:roleId",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.ROLES_MANAGE),
    validateBody(updateRoleSchema),
    asyncHandler(async (req, res) => {
      const roleId = req.params.roleId;
      if (!roleId) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "Role id is required");
      }
      sendData(res, await roleService.update(req.tenant!.businessId, roleId, req.body));
    }),
  );

  return router;
}

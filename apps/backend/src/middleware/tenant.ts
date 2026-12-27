import type { NextFunction, Request, Response } from "express";
import { ErrorCode } from "@retail/shared";
import { AppError } from "../http/appError.js";
import type { BusinessService } from "../modules/business/business.service.js";

export function requireTenant(businessService: BusinessService) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      if (!req.auth) {
        throw new AppError(ErrorCode.UNAUTHENTICATED, "Authentication is required");
      }

      req.tenant = await businessService.resolveTenant(req.auth.userId, req.auth.sessionId);
      next();
    } catch (error) {
      next(error);
    }
  };
}

export function requireAnyPermission(...permissions: string[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!permissions.some((permission) => req.tenant?.permissions.includes(permission))) {
      next(new AppError(ErrorCode.FORBIDDEN, "You do not have permission to perform this action"));
      return;
    }
    next();
  };
}

export function requirePermission(permission: string) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.tenant?.permissions.includes(permission)) {
      next(new AppError(ErrorCode.FORBIDDEN, "You do not have permission to perform this action"));
      return;
    }
    next();
  };
}

export function requireWritableBusiness(req: Request, _res: Response, next: NextFunction) {
  if (req.tenant?.businessStatus === "suspended" || req.tenant?.businessStatus === "cancelled") {
    next(new AppError(ErrorCode.BUSINESS_SUSPENDED, "This business is suspended"));
    return;
  }
  next();
}

export function requireBranchAccess(getBranchId: (req: Request) => string | undefined) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const allowed = req.tenant?.allowedBranchIds ?? [];
    if (allowed.length === 0) {
      next();
      return;
    }

    const branchId = getBranchId(req);
    if (!branchId || !allowed.includes(branchId)) {
      next(new AppError(ErrorCode.BRANCH_FORBIDDEN, "You do not have access to this branch"));
      return;
    }
    next();
  };
}

export function requirePlatformAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.auth?.user.platformRole !== "platform_admin") {
    next(new AppError(ErrorCode.FORBIDDEN, "Platform administrator access is required"));
    return;
  }
  next();
}

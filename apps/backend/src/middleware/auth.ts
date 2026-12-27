import type { NextFunction, Request, Response } from "express";
import { ErrorCode } from "@retail/shared";
import { AppError } from "../http/appError.js";
import type { AuthService } from "../modules/auth/auth.service.js";

export function requireAuth(authService: AuthService) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const header = req.header("authorization");
      if (!header?.startsWith("Bearer ")) {
        throw new AppError(ErrorCode.UNAUTHENTICATED, "Authentication is required");
      }

      req.auth = await authService.authenticateAccessToken(header.slice("Bearer ".length).trim());
      next();
    } catch (error) {
      next(error);
    }
  };
}

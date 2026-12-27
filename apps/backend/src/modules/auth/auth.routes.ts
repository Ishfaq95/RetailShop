import { Router } from "express";
import {
  forgotPasswordSchema,
  loginSchema,
  logoutSchema,
  refreshSchema,
  registerSchema,
  resetPasswordSchema,
} from "@retail/shared";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import { sendData } from "../../http/response.js";
import type { BusinessService } from "../business/business.service.js";
import type { AuthService } from "./auth.service.js";

export function createAuthRouter(authService: AuthService, businessService: BusinessService) {
  const router = Router();

  router.post(
    "/register",
    validateBody(registerSchema),
    asyncHandler(async (req, res) => {
      const result = await authService.register({
        ...req.body,
        deviceInfo: req.header("user-agent") ?? undefined,
      });
      sendData(res, result, {}, 201);
    }),
  );

  router.post(
    "/login",
    validateBody(loginSchema),
    asyncHandler(async (req, res) => {
      const result = await authService.login({
        ...req.body,
        deviceInfo: req.header("user-agent") ?? undefined,
      });
      sendData(res, result);
    }),
  );

  router.post(
    "/refresh",
    validateBody(refreshSchema),
    asyncHandler(async (req, res) => {
      const result = await authService.refresh(req.body.refreshToken, req.header("user-agent") ?? undefined);
      sendData(res, result);
    }),
  );

  router.post(
    "/logout",
    validateBody(logoutSchema),
    asyncHandler(async (req, res) => {
      const header = req.header("authorization");
      let sessionId: string | undefined;
      if (header?.startsWith("Bearer ")) {
        try {
          const auth = await authService.authenticateAccessToken(header.slice("Bearer ".length).trim());
          sessionId = auth.sessionId;
        } catch {
          sessionId = undefined;
        }
      }

      await authService.logout({
        sessionId,
        refreshToken: req.body.refreshToken,
      });
      sendData(res, { loggedOut: true });
    }),
  );

  router.post(
    "/password/forgot",
    validateBody(forgotPasswordSchema),
    asyncHandler(async (req, res) => {
      const result = await authService.requestPasswordReset(req.body);
      sendData(res, {
        accepted: true,
        delivery: "pending_provider",
        ...(result.resetToken ? { resetToken: result.resetToken } : {}),
      });
    }),
  );

  router.post(
    "/password/reset",
    validateBody(resetPasswordSchema),
    asyncHandler(async (req, res) => {
      await authService.resetPassword(req.body.token, req.body.password);
      sendData(res, { reset: true });
    }),
  );

  router.get(
    "/me",
    requireAuth(authService),
    asyncHandler(async (req, res) => {
      const result = await authService.getMe(req.auth!.userId);
      const memberships = await businessService.listMemberships(req.auth!.userId);
      sendData(res, { ...result, memberships });
    }),
  );

  return router;
}

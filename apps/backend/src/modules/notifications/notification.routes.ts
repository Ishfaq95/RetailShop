import { Router } from "express";
import { z } from "zod";
import { readLimit, readPage } from "../../http/pagination.js";
import { sendData } from "../../http/response.js";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { validateBody } from "../../middleware/validate.js";
import type { AuthService } from "../auth/auth.service.js";
import type { NotificationService } from "./notification.service.js";

const deviceSchema = z.object({
  token: z.string().min(8).max(512),
  platform: z.enum(["android", "ios", "web"]),
});

const preferenceSchema = z.object({
  inApp: z.boolean(),
  push: z.boolean(),
  businessId: z.string().regex(/^[a-fA-F0-9]{24}$/).optional(),
});

export function createNotificationRouter(authService: AuthService, notifications: NotificationService) {
  const router = Router();
  const auth = requireAuth(authService);

  router.get(
    "/notifications",
    auth,
    asyncHandler(async (req, res) => {
      const page = readPage(req.query.page);
      const limit = readLimit(req.query.limit);
      const result = await notifications.listMine(req.auth!.userId, page, limit);
      sendData(res, result.notifications, { page, limit, total: result.total, sort: "-createdAt" });
    }),
  );
  router.get(
    "/notifications/unread-count",
    auth,
    asyncHandler(async (req, res) => {
      sendData(res, await notifications.unreadCount(req.auth!.userId));
    }),
  );
  router.post(
    "/notifications/read-all",
    auth,
    asyncHandler(async (req, res) => {
      sendData(res, await notifications.markAllRead(req.auth!.userId));
    }),
  );
  router.post(
    "/notifications/:id/read",
    auth,
    asyncHandler(async (req, res) => {
      sendData(res, await notifications.markRead(req.auth!.userId, req.params.id ?? ""));
    }),
  );
  router.post(
    "/devices",
    auth,
    validateBody(deviceSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await notifications.registerDevice(req.auth!.userId, req.body.token, req.body.platform), {}, 201);
    }),
  );
  router.delete(
    "/devices",
    auth,
    validateBody(deviceSchema.pick({ token: true })),
    asyncHandler(async (req, res) => {
      sendData(res, await notifications.removeDevice(req.auth!.userId, req.body.token));
    }),
  );
  router.get(
    "/notification-preferences",
    auth,
    asyncHandler(async (req, res) => {
      const businessId = typeof req.query.businessId === "string" ? req.query.businessId : undefined;
      sendData(res, await notifications.getPreferences(req.auth!.userId, businessId));
    }),
  );
  router.put(
    "/notification-preferences",
    auth,
    validateBody(preferenceSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await notifications.savePreferences(req.auth!.userId, req.body));
    }),
  );

  return router;
}

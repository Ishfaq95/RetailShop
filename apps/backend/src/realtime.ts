import type { Server as HttpServer } from "node:http";
import { Server } from "socket.io";
import type { Env } from "./config/env.js";
import type { Logger } from "./config/logger.js";
import type { AuthService } from "./modules/auth/auth.service.js";
import type { BusinessService } from "./modules/business/business.service.js";
import type { NotificationService } from "./modules/notifications/notification.service.js";
import { MembershipModel } from "./modules/business/membership.model.js";

export function attachRealtime(
  httpServer: HttpServer,
  env: Env,
  logger: Logger,
  authService: AuthService,
  businessService: BusinessService,
  notifications: NotificationService,
) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
    },
  });

  io.use(async (socket, next) => {
    try {
      const header = socket.handshake.headers.authorization;
      const token =
        (typeof socket.handshake.auth?.token === "string" ? socket.handshake.auth.token : undefined) ??
        (header?.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : undefined);
      if (!token) {
        next(new Error("Authentication is required"));
        return;
      }
      const auth = await authService.authenticateAccessToken(token);
      socket.data.userId = auth.userId;
      socket.data.sessionId = auth.sessionId;
      next();
    } catch {
      next(new Error("Authentication is required"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    void socket.join(`user:${userId}`);
    void MembershipModel.find({ userId, status: "active" }).then(async (memberships) => {
      for (const membership of memberships) {
        await socket.join(`business:${membership.businessId.toString()}`);
        for (const branchId of membership.branchIds) {
          await socket.join(`business:${membership.businessId.toString()}:branch:${branchId.toString()}`);
        }
      }
    });

    socket.on("join", async (room: unknown, ack?: (result: { ok: boolean; error?: string }) => void) => {
      try {
        if (typeof room !== "string") {
          ack?.({ ok: false, error: "Room is required" });
          return;
        }
        const allowed = await authorizeRoom(userId, socket.data.sessionId as string, room, businessService, notifications);
        if (!allowed) {
          ack?.({ ok: false, error: "You cannot join that room" });
          return;
        }
        await socket.join(room);
        ack?.({ ok: true });
      } catch (error) {
        logger.warn({ err: error }, "Socket room join failed");
        ack?.({ ok: false, error: "You cannot join that room" });
      }
    });
  });

  notifications.attachIo(io);
  return io;
}

async function authorizeRoom(
  userId: string,
  sessionId: string,
  room: string,
  businessService: BusinessService,
  notifications: NotificationService,
) {
  if (room === `user:${userId}`) return true;

  const businessMatch = room.match(/^business:([a-fA-F0-9]{24})$/);
  if (businessMatch?.[1]) {
    const membership = await MembershipModel.findOne({ userId, businessId: businessMatch[1], status: "active" });
    return Boolean(membership);
  }

  const branchMatch = room.match(/^business:([a-fA-F0-9]{24}):branch:([a-fA-F0-9]{24})$/);
  if (branchMatch?.[1] && branchMatch[2]) {
    try {
      const tenant = await businessService.resolveTenant(userId, sessionId);
      if (tenant.businessId !== branchMatch[1]) return false;
      return tenant.allowedBranchIds.length === 0 || tenant.allowedBranchIds.includes(branchMatch[2]);
    } catch {
      return false;
    }
  }

  const orderMatch = room.match(/^order:([a-fA-F0-9]{24})$/);
  if (orderMatch?.[1]) {
    let membershipBusinessId: string | undefined;
    try {
      membershipBusinessId = (await businessService.resolveTenant(userId, sessionId)).businessId;
    } catch {
      membershipBusinessId = undefined;
    }
    return notifications.canJoinOrderRoom(userId, orderMatch[1], membershipBusinessId);
  }

  return false;
}

export type RealtimeServer = ReturnType<typeof attachRealtime>;

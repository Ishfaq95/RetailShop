import { ErrorCode, Permission } from "@retail/shared";
import type { Server } from "socket.io";
import { AppError } from "../../http/appError.js";
import { MembershipModel } from "../business/membership.model.js";
import { RoleModel } from "../business/role.model.js";
import { CustomerOrderModel } from "../orders/order.models.js";
import { DeliveryModel } from "../delivery/delivery.models.js";
import {
  DeviceTokenModel,
  NotificationModel,
  NotificationPreferenceModel,
  OutboxEventModel,
} from "./notification.models.js";
import { deepLinkFor, renderTemplate } from "./notification.templates.js";
import type { PushProvider } from "./push.provider.js";

type EventPayload = Record<string, unknown>;

const staffPermissionFor: Record<string, string[]> = {
  "order.created": [Permission.ORDERS_READ],
  "order.status_changed": [Permission.ORDERS_READ],
  "order.ready": [Permission.ORDERS_READ],
  "order.out_for_delivery": [Permission.ORDERS_READ, Permission.DELIVERY_READ, Permission.DELIVERY_UPDATE_ASSIGNED],
  "order.delivered": [Permission.ORDERS_READ],
  "payment.status_changed": [Permission.PAYMENTS_READ],
  "stock.changed": [Permission.INVENTORY_READ],
  "dashboard.counters_changed": [Permission.SALES_READ, Permission.ORDERS_READ, Permission.REPORTS_OPERATIONAL],
  "staff.operational_update": [Permission.DELIVERY_READ, Permission.DELIVERY_UPDATE_ASSIGNED, Permission.CASH_SESSION_MANAGE],
};

export class NotificationService {
  constructor(
    private readonly push: PushProvider,
    private io: Server | null = null,
  ) {}

  attachIo(io: Server) {
    this.io = io;
  }

  async listMine(userId: string, page: number, limit: number) {
    const filter = { userId, channel: "in_app" as const };
    const [total, rows] = await Promise.all([
      NotificationModel.countDocuments(filter),
      NotificationModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ]);
    return { total, notifications: rows.map((row) => this.toPublic(row)) };
  }

  async unreadCount(userId: string) {
    const unread = await NotificationModel.countDocuments({ userId, channel: "in_app", readAt: { $exists: false } });
    return { unread };
  }

  async markRead(userId: string, notificationId: string) {
    const row = await NotificationModel.findOne({ _id: notificationId, userId, channel: "in_app" });
    if (!row) throw new AppError(ErrorCode.NOT_FOUND, "Notification was not found");
    if (!row.readAt) {
      row.readAt = new Date();
      await row.save();
    }
    return this.toPublic(row);
  }

  async markAllRead(userId: string) {
    await NotificationModel.updateMany(
      { userId, channel: "in_app", readAt: { $exists: false } },
      { $set: { readAt: new Date() } },
    );
    return this.unreadCount(userId);
  }

  async registerDevice(userId: string, token: string, platform: "android" | "ios" | "web") {
    await DeviceTokenModel.findOneAndUpdate(
      { token },
      { $set: { userId, platform, lastSeenAt: new Date() } },
      { upsert: true, new: true },
    );
    return { token, platform };
  }

  async removeDevice(userId: string, token: string) {
    await DeviceTokenModel.deleteOne({ userId, token });
    return { removed: true };
  }

  async getPreferences(userId: string, businessId?: string) {
    const row = await NotificationPreferenceModel.findOne({
      userId,
      businessId: businessId ?? null,
    });
    return {
      inApp: row?.inApp ?? true,
      push: row?.push ?? true,
      businessId: businessId ?? null,
    };
  }

  async savePreferences(userId: string, input: { inApp: boolean; push: boolean; businessId?: string }) {
    await NotificationPreferenceModel.findOneAndUpdate(
      { userId, businessId: input.businessId ?? null },
      { $set: { inApp: input.inApp, push: input.push, userId, businessId: input.businessId ?? null } },
      { upsert: true },
    );
    return this.getPreferences(userId, input.businessId);
  }

  async publishPending(limit = 25) {
    const due = await OutboxEventModel.find({
      status: { $in: ["pending", "failed"] },
      availableAt: { $lte: new Date() },
    })
      .sort({ createdAt: 1 })
      .limit(limit);

    let published = 0;
    for (const event of due) {
      try {
        await this.publishEvent(event.eventId, event.businessId.toString(), event.type, event.payload as EventPayload);
        event.status = "published";
        event.attempts += 1;
        event.set("lastError", undefined);
        await event.save();
        published += 1;
      } catch (error) {
        event.status = "failed";
        event.attempts += 1;
        event.lastError = error instanceof Error ? error.message : "Publish failed";
        event.availableAt = new Date(Date.now() + Math.min(60_000, 1000 * 2 ** event.attempts));
        await event.save();
      }
    }
    return { published, attempted: due.length };
  }

  private async publishEvent(eventId: string, businessId: string, type: string, payload: EventPayload) {
    const socketPayload = {
      eventId,
      type,
      businessId,
      payload: this.publicPayload(payload),
    };

    this.emitRooms(businessId, type, payload, socketPayload);

    if (type === "stock.changed" || type === "dashboard.counters_changed") {
      return;
    }

    const recipients = await this.recipientsFor(businessId, type, payload);
    const rendered = renderTemplate(type, payload);
    const deepLink = deepLinkFor(type, payload);

    for (const userId of recipients) {
      const prefs = await this.effectivePreferences(userId, businessId);
      if (prefs.inApp) {
        await this.upsertNotification({
          eventId,
          userId,
          businessId,
          channel: "in_app",
          type,
          title: rendered.title,
          body: rendered.body,
          deepLink,
          payload: this.publicPayload(payload),
          deliveryStatus: "delivered",
        });
      }
      if (prefs.push) {
        await this.deliverPush(eventId, userId, businessId, type, rendered, deepLink, payload);
      }
    }
  }

  private async deliverPush(
    eventId: string,
    userId: string,
    businessId: string,
    type: string,
    rendered: { title: string; body: string },
    deepLink: string,
    payload: EventPayload,
  ) {
    const tokens = await DeviceTokenModel.find({ userId });
    if (tokens.length === 0) {
      await this.upsertNotification({
        eventId,
        userId,
        businessId,
        channel: "push",
        type,
        title: rendered.title,
        body: rendered.body,
        deepLink,
        payload: this.publicPayload(payload),
        deliveryStatus: "skipped",
      });
      return;
    }

    let lastError: string | undefined;
    for (const device of tokens) {
      try {
        await this.push.send(device.token, {
          title: rendered.title,
          body: rendered.body,
          deepLink,
          data: { type, eventId },
        });
      } catch (error) {
        lastError = error instanceof Error ? error.message : "Push failed";
      }
    }

    await this.upsertNotification({
      eventId,
      userId,
      businessId,
      channel: "push",
      type,
      title: rendered.title,
      body: rendered.body,
      deepLink,
      payload: this.publicPayload(payload),
      deliveryStatus: lastError ? "failed" : "delivered",
      ...(lastError ? { lastError } : {}),
    });
    if (lastError) throw new Error(lastError);
  }

  private async upsertNotification(input: {
    eventId: string;
    userId: string;
    businessId: string;
    channel: "in_app" | "push";
    type: string;
    title: string;
    body: string;
    deepLink: string;
    payload: EventPayload;
    deliveryStatus: "delivered" | "failed" | "skipped";
    lastError?: string;
  }) {
    await NotificationModel.updateOne(
      { eventId: input.eventId, userId: input.userId, channel: input.channel },
      {
        $setOnInsert: {
          eventId: input.eventId,
          userId: input.userId,
          businessId: input.businessId,
          channel: input.channel,
          type: input.type,
          title: input.title,
          body: input.body,
          deepLink: input.deepLink,
          payload: input.payload,
        },
        $set: {
          deliveryStatus: input.deliveryStatus,
          ...(input.lastError ? { lastError: input.lastError } : {}),
        },
        $inc: { attempts: 1 },
      },
      { upsert: true },
    );
  }

  private emitRooms(businessId: string, type: string, payload: EventPayload, socketPayload: EventPayload) {
    if (!this.io) return;
    const rooms = new Set<string>([`business:${businessId}`]);
    if (typeof payload.branchId === "string") rooms.add(`business:${businessId}:branch:${payload.branchId}`);
    if (typeof payload.orderId === "string") rooms.add(`order:${payload.orderId}`);
    if (typeof payload.customerUserId === "string") rooms.add(`user:${payload.customerUserId}`);
    if (typeof payload.assignedUserId === "string") rooms.add(`user:${payload.assignedUserId}`);
    for (const room of rooms) {
      this.io.to(room).emit("domain.event", socketPayload);
    }
    this.io.to(`business:${businessId}`).emit(type, socketPayload);
  }

  private async recipientsFor(businessId: string, type: string, payload: EventPayload) {
    const recipients = new Set<string>();
    if (typeof payload.customerUserId === "string") recipients.add(payload.customerUserId);
    if (typeof payload.assignedUserId === "string") recipients.add(payload.assignedUserId);

    const needed = staffPermissionFor[type] ?? [];
    if (needed.length === 0) return [...recipients];

    const memberships = await MembershipModel.find({ businessId, status: "active" });
    const roleIds = memberships.flatMap((membership) => membership.roleIds);
    const roles = await RoleModel.find({ _id: { $in: roleIds }, businessId });
    const permissionsByRole = new Map(roles.map((role) => [role._id.toString(), role.permissionKeys]));

    for (const membership of memberships) {
      const permissions = new Set(membership.roleIds.flatMap((roleId) => permissionsByRole.get(roleId.toString()) ?? []));
      if (!needed.some((permission) => permissions.has(permission))) continue;
      if (
        typeof payload.branchId === "string" &&
        membership.branchIds.length > 0 &&
        !membership.branchIds.some((branchId) => branchId.toString() === payload.branchId)
      ) {
        continue;
      }
      recipients.add(membership.userId.toString());
    }
    return [...recipients];
  }

  private async effectivePreferences(userId: string, businessId: string) {
    const specific = await NotificationPreferenceModel.findOne({ userId, businessId });
    if (specific) return { inApp: specific.inApp, push: specific.push };
    const global = await NotificationPreferenceModel.findOne({ userId, businessId: null });
    return { inApp: global?.inApp ?? true, push: global?.push ?? true };
  }

  private publicPayload(payload: EventPayload) {
    const allowed = [
      "orderId",
      "orderNumber",
      "status",
      "branchId",
      "paymentId",
      "saleId",
      "deliveryId",
      "variantId",
      "summary",
    ];
    return Object.fromEntries(Object.entries(payload).filter(([key]) => allowed.includes(key)));
  }

  private toPublic(row: {
    _id: { toString(): string };
    type: string;
    title: string;
    body: string;
    deepLink?: string | null;
    payload?: unknown;
    readAt?: Date | null;
    createdAt?: Date;
    businessId?: { toString(): string } | null;
  }) {
    return {
      id: row._id.toString(),
      type: row.type,
      title: row.title,
      body: row.body,
      deepLink: row.deepLink ?? null,
      payload: row.payload ?? {},
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      businessId: row.businessId ? row.businessId.toString() : null,
    };
  }

  async canJoinOrderRoom(userId: string, orderId: string, membershipBusinessId?: string) {
    const order = await CustomerOrderModel.findById(orderId);
    if (!order) return false;
    if (order.userId.toString() === userId) return true;
    if (!membershipBusinessId || order.businessId.toString() !== membershipBusinessId) return false;
    const membership = await MembershipModel.findOne({ userId, businessId: membershipBusinessId, status: "active" });
    if (!membership) return false;
    const roles = await RoleModel.find({ _id: { $in: membership.roleIds }, businessId: membershipBusinessId });
    const permissions = new Set(roles.flatMap((role) => role.permissionKeys));
    if (permissions.has(Permission.ORDERS_READ)) return true;
    if (permissions.has(Permission.DELIVERY_UPDATE_ASSIGNED) || permissions.has(Permission.DELIVERY_MANAGE)) {
      const job = await DeliveryModel.findOne({ orderId, businessId: membershipBusinessId });
      return Boolean(job && (!job.assignedMembershipId || job.assignedMembershipId.toString() === membership._id.toString() || permissions.has(Permission.DELIVERY_MANAGE)));
    }
    return false;
  }
}

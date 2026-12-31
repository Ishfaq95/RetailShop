import { randomUUID } from "node:crypto";
import {
  ErrorCode,
  Permission,
  type AssignDeliveryInput,
  type CompleteDeliveryInput,
  type CreateDeliveryInput,
  type FailDeliveryInput,
  type ReturnDeliveryInput,
} from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { UserModel } from "../auth/user.model.js";
import { MembershipModel } from "../business/membership.model.js";
import { RoleModel } from "../business/role.model.js";
import { CustomerOrderModel } from "../orders/order.models.js";
import type { OrderService } from "../orders/order.service.js";
import { FileModel } from "../storage/file.model.js";
import { requireMatchingFileMime } from "../storage/fileType.js";
import type { ObjectStorage } from "../storage/objectStorage.js";
import { DeliveryModel } from "./delivery.models.js";
import { recordDashboardChange, recordOrderChange, recordStaffUpdate } from "../notifications/domainEvents.js";

type BranchScope = string[];

const allowedProofMimes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxProofBytes = 2 * 1024 * 1024;
const openJobStatuses = new Set([
  "pending",
  "assigned",
  "ready",
  "out_for_delivery",
  "partially_completed",
  "failed",
  "returned",
]);

export class DeliveryService {
  constructor(
    private readonly orders: OrderService,
    private readonly storage: ObjectStorage,
  ) {}

  async list(
    businessId: string,
    actor: { membershipId: string; permissions: string[] },
    allowedBranchIds: BranchScope,
    status?: string,
    branchId?: string,
  ) {
    if (branchId) this.assertBranch(allowedBranchIds, branchId);
    const filter: Record<string, unknown> = { businessId };
    if (status) filter.status = status;
    if (branchId) filter.branchId = branchId;
    else if (allowedBranchIds.length > 0) filter.branchId = { $in: allowedBranchIds };
    if (!actor.permissions.includes(Permission.DELIVERY_MANAGE)) {
      filter.assignedMembershipId = actor.membershipId;
    }
    const jobs = await DeliveryModel.find(filter).sort({ createdAt: -1 }).limit(100);
    return jobs.map((job) => this.toPublic(job as never));
  }

  async listAssignees(businessId: string) {
    const memberships = await MembershipModel.find({ businessId, status: "active" }).sort({ createdAt: 1 });
    const users = await UserModel.find({ _id: { $in: memberships.map((item) => item.userId) } });
    const userById = new Map(users.map((user) => [user._id.toString(), user]));
    return memberships.map((membership) => {
      const user = userById.get(membership.userId.toString());
      return {
        id: membership._id.toString(),
        status: membership.status,
        user: user ? { id: user._id.toString(), name: user.name } : null,
      };
    });
  }

  async get(
    businessId: string,
    deliveryId: string,
    actor: { membershipId: string; permissions: string[] },
    allowedBranchIds: BranchScope,
  ) {
    const job = await this.requireJob(businessId, deliveryId);
    this.assertBranch(allowedBranchIds, job.branchId.toString());
    this.assertCanRead(job, actor);
    return this.toPublic(job as never);
  }

  async create(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    input: CreateDeliveryInput,
  ) {
    return this.ensureForOrder(businessId, actorId, allowedBranchIds, input.orderId);
  }

  async ensureForOrder(businessId: string, actorId: string, allowedBranchIds: BranchScope, orderId: string) {
    const order = await CustomerOrderModel.findOne({ _id: orderId, businessId });
    if (!order) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
    this.assertBranch(allowedBranchIds, order.branchId.toString());
    if (!["confirmed", "processing", "ready", "out_for_delivery", "partially_fulfilled"].includes(order.status)) {
      throw new AppError(ErrorCode.CONFLICT, "A pickup or delivery job can be created only after the order is confirmed");
    }
    const existing = await DeliveryModel.findOne({ businessId, orderId });
    if (existing) return this.toPublic(existing as never);

    const created = await DeliveryModel.create({
      businessId,
      branchId: order.branchId,
      orderId: order._id,
      type: order.fulfilmentType,
      method: order.fulfilmentType === "pickup" ? "pickup" : "staff",
      status: order.status === "ready" ? "ready" : order.status === "out_for_delivery" ? "out_for_delivery" : "pending",
      ...(order.deliveryAddress ? { deliveryAddress: order.deliveryAddress } : {}),
      ...(order.deliveryContactName ? { contactName: order.deliveryContactName } : {}),
      ...(order.deliveryContactPhone ? { contactPhone: order.deliveryContactPhone } : {}),
      feeMinor: order.deliveryFeeMinor ?? 0,
      statusHistory: [
        {
          from: "pending",
          to: "pending",
          actorId,
          reason: order.fulfilmentType === "pickup" ? "Pickup job created" : "Delivery job created",
          createdAt: new Date(),
        },
      ],
    });
    return this.toPublic(created as never);
  }

  async assign(
    businessId: string,
    actorId: string,
    allowedBranchIds: BranchScope,
    deliveryId: string,
    input: AssignDeliveryInput,
  ) {
    const job = await this.requireJob(businessId, deliveryId);
    this.assertBranch(allowedBranchIds, job.branchId.toString());
    if (job.type !== "delivery") {
      throw new AppError(ErrorCode.CONFLICT, "Pickup jobs do not need a delivery assignment");
    }
    if (!["pending", "assigned", "failed", "returned", "out_for_delivery", "partially_completed"].includes(job.status)) {
      throw new AppError(ErrorCode.CONFLICT, "This delivery cannot be assigned in its current status");
    }

    if (input.membershipId) {
      const membership = await MembershipModel.findOne({
        _id: input.membershipId,
        businessId,
        status: "active",
      });
      if (!membership) throw new AppError(ErrorCode.NOT_FOUND, "Staff membership was not found");
      if (membership.branchIds.length > 0 && !membership.branchIds.some((id) => id.toString() === job.branchId.toString())) {
        throw new AppError(ErrorCode.BRANCH_FORBIDDEN, "That staff member cannot work this branch");
      }
      const roles = await RoleModel.find({ _id: { $in: membership.roleIds }, businessId });
      const permissions = new Set(roles.flatMap((role) => role.permissionKeys));
      if (!permissions.has(Permission.DELIVERY_UPDATE_ASSIGNED) && !permissions.has(Permission.DELIVERY_MANAGE)) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "That staff member cannot take delivery jobs");
      }
      job.assignedMembershipId = membership._id;
      job.assignedUserId = membership.userId;
      job.method = "staff";
      job.set("courierName", undefined);
      job.set("courierPhone", undefined);
      job.set("courierReference", undefined);
    } else {
      job.method = "courier";
      if (input.courierName) job.courierName = input.courierName;
      if (input.courierPhone) job.courierPhone = input.courierPhone;
      if (input.courierReference) job.courierReference = input.courierReference;
      job.set("assignedMembershipId", undefined);
      job.set("assignedUserId", undefined);
    }

    const nextStatus = job.status === "out_for_delivery" || job.status === "partially_completed" ? job.status : "assigned";
    this.pushHistory(job as never, actorId, nextStatus, input.reason ?? "Delivery assigned");
    job.status = nextStatus;
    job.set("failReason", undefined);
    job.set("returnReason", undefined);
    await job.save();
    await recordStaffUpdate(businessId, {
      deliveryId: job._id.toString(),
      orderId: job.orderId.toString(),
      branchId: job.branchId.toString(),
      status: job.status,
      summary: "Delivery assignment updated",
      ...(job.assignedUserId ? { assignedUserId: job.assignedUserId.toString() } : {}),
    });
    return this.toPublic(job as never);
  }

  async requireAssigned(businessId: string, orderId: string) {
    const job = await DeliveryModel.findOne({ businessId, orderId });
    if (!job) throw new AppError(ErrorCode.CONFLICT, "Create and assign a delivery job before sending the order out");
    if (job.type === "delivery" && !job.assignedMembershipId && !job.courierName) {
      throw new AppError(ErrorCode.CONFLICT, "Assign a staff member or courier before sending the order out");
    }
  }

  async syncOrderStatus(businessId: string, actorId: string, orderId: string, orderStatus: string) {
    const job = await DeliveryModel.findOne({ businessId, orderId });
    if (!job || !openJobStatuses.has(job.status)) return;
    if (orderStatus === "ready" && job.status !== "ready") {
      this.pushHistory(job as never, actorId, "ready", "Order ready for pickup");
      job.status = "ready";
      await job.save();
    }
    if (orderStatus === "out_for_delivery" && job.status !== "out_for_delivery") {
      this.pushHistory(job as never, actorId, "out_for_delivery", "Order out for delivery");
      job.status = "out_for_delivery";
      await job.save();
    }
  }

  async syncFulfilment(businessId: string, actorId: string, orderId: string, orderStatus: string) {
    const job = await DeliveryModel.findOne({ businessId, orderId });
    if (!job || !openJobStatuses.has(job.status)) return;
    if (orderStatus === "completed") {
      job.completedAt = new Date();
      this.pushHistory(job as never, actorId, "completed", "Order fulfilled");
      job.status = "completed";
      await job.save();
      await recordDashboardChange(businessId, job.branchId.toString());
      return;
    }
    if (orderStatus === "partially_fulfilled" && job.status !== "partially_completed") {
      this.pushHistory(job as never, actorId, "partially_completed", "Order partially fulfilled");
      job.status = "partially_completed";
      await job.save();
      await recordDashboardChange(businessId, job.branchId.toString());
    }
  }

  async complete(
    businessId: string,
    actor: { userId: string; membershipId: string; permissions: string[] },
    allowedBranchIds: BranchScope,
    deliveryId: string,
    input: CompleteDeliveryInput,
  ) {
    const job = await this.requireJob(businessId, deliveryId);
    this.assertBranch(allowedBranchIds, job.branchId.toString());
    this.assertCanUpdate(job, actor);
    if (job.type === "pickup" && !["ready", "partially_completed"].includes(job.status)) {
      throw new AppError(ErrorCode.CONFLICT, "Mark the pickup order ready before completing handover");
    }
    if (job.type === "delivery" && !["out_for_delivery", "partially_completed"].includes(job.status)) {
      throw new AppError(ErrorCode.CONFLICT, "Mark the delivery out for delivery before completing it");
    }

    const order = await CustomerOrderModel.findOne({ _id: job.orderId, businessId });
    if (!order) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
    const remaining = this.orders.remainingOpenLines(order as never);
    const lines = input.lines ?? remaining;
    if (lines.length > 0) {
      await this.orders.fulfil(businessId, actor.userId, allowedBranchIds, job.orderId.toString(), {
        lines,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      });
    }

    const updatedOrder = await CustomerOrderModel.findOne({ _id: job.orderId, businessId });
    const stillOpen = updatedOrder ? this.orders.remainingOpenLines(updatedOrder as never).length > 0 : false;
    const nextStatus = stillOpen ? "partially_completed" : "completed";
    if (input.proofNote) job.proofNote = input.proofNote;
    if (nextStatus === "completed") job.completedAt = new Date();
    this.pushHistory(
      job as never,
      actor.userId,
      nextStatus,
      stillOpen ? "Partial handover recorded" : "Handover completed",
    );
    job.status = nextStatus;
    await job.save();
    await recordDashboardChange(businessId, job.branchId.toString());
    return this.toPublic(job as never);
  }

  async fail(
    businessId: string,
    actor: { userId: string; membershipId: string; permissions: string[] },
    allowedBranchIds: BranchScope,
    deliveryId: string,
    input: FailDeliveryInput,
  ) {
    const job = await this.requireJob(businessId, deliveryId);
    this.assertBranch(allowedBranchIds, job.branchId.toString());
    this.assertCanUpdate(job, actor);
    if (job.type !== "delivery") {
      throw new AppError(ErrorCode.CONFLICT, "Only a delivery job can fail");
    }
    if (!["out_for_delivery", "partially_completed"].includes(job.status)) {
      throw new AppError(ErrorCode.CONFLICT, "This delivery cannot fail in its current status");
    }
    job.failReason = input.reason;
    this.pushHistory(job as never, actor.userId, "failed", input.reason);
    job.status = "failed";
    await job.save();
    await recordStaffUpdate(businessId, {
      deliveryId: job._id.toString(),
      orderId: job.orderId.toString(),
      branchId: job.branchId.toString(),
      status: job.status,
      summary: "Delivery failed",
      ...(job.assignedUserId ? { assignedUserId: job.assignedUserId.toString() } : {}),
    });
    return this.toPublic(job as never);
  }

  async returnToShop(
    businessId: string,
    actor: { userId: string; membershipId: string; permissions: string[] },
    allowedBranchIds: BranchScope,
    deliveryId: string,
    input: ReturnDeliveryInput,
  ) {
    const job = await this.requireJob(businessId, deliveryId);
    this.assertBranch(allowedBranchIds, job.branchId.toString());
    this.assertCanUpdate(job, actor);
    if (job.status !== "failed") {
      throw new AppError(ErrorCode.CONFLICT, "Return to shop is allowed only after a failed delivery");
    }
    const order = await CustomerOrderModel.findOne({ _id: job.orderId, businessId });
    if (!order) throw new AppError(ErrorCode.NOT_FOUND, "Order was not found");
    if (!["out_for_delivery", "partially_fulfilled", "processing"].includes(order.status)) {
      throw new AppError(ErrorCode.CONFLICT, "This order cannot return to shop in its current status");
    }
    if (order.status !== "partially_fulfilled") {
      const previous = order.status;
      order.status = "confirmed";
      order.statusHistory.push({
        from: previous,
        to: "confirmed",
        actorId: actor.userId as never,
        reason: input.reason,
        createdAt: new Date(),
      });
      await order.save();
      await recordOrderChange(order as never, "status");
    }
    job.returnReason = input.reason;
    this.pushHistory(job as never, actor.userId, "returned", input.reason);
    job.status = "returned";
    await job.save();
    await recordStaffUpdate(businessId, {
      deliveryId: job._id.toString(),
      orderId: job.orderId.toString(),
      branchId: job.branchId.toString(),
      status: job.status,
      summary: "Delivery returned to shop",
      ...(job.assignedUserId ? { assignedUserId: job.assignedUserId.toString() } : {}),
    });
    return this.toPublic(job as never);
  }

  async cancelForOrder(businessId: string, actorId: string, orderId: string, reason: string) {
    const job = await DeliveryModel.findOne({ businessId, orderId });
    if (!job || job.status === "cancelled" || job.status === "completed") return;
    this.pushHistory(job as never, actorId, "cancelled", reason);
    job.status = "cancelled";
    await job.save();
  }

  async addProof(
    businessId: string,
    actor: { userId: string; membershipId: string; permissions: string[] },
    allowedBranchIds: BranchScope,
    deliveryId: string,
    file: { buffer: Buffer; mimetype: string; size: number },
  ) {
    const job = await this.requireJob(businessId, deliveryId);
    this.assertBranch(allowedBranchIds, job.branchId.toString());
    this.assertCanUpdate(job, actor);
    requireMatchingFileMime(
      file.buffer,
      file.mimetype,
      allowedProofMimes,
      "Only JPEG, PNG, and WebP proof images are allowed",
    );
    if (file.size <= 0 || file.size > maxProofBytes) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Proof image must be between 1 byte and 2 MB");
    }
    const extension = file.mimetype === "image/png" ? "png" : file.mimetype === "image/webp" ? "webp" : "jpg";
    const storageKey = `${businessId}/deliveries/${deliveryId}/${randomUUID()}.${extension}`;
    const stored = await this.storage.put(storageKey, file.buffer, file.mimetype);
    const record = await FileModel.create({
      businessId,
      ownerType: "delivery",
      ownerId: job._id,
      storageKey: stored.key,
      mime: stored.mime,
      size: stored.size,
      checksum: stored.checksum,
      createdBy: actor.userId,
    });
    job.proofFileId = record._id;
    await job.save();
    return { fileId: record._id.toString(), mime: record.mime, size: record.size };
  }

  async readProof(
    businessId: string,
    actor: { membershipId: string; permissions: string[] },
    allowedBranchIds: BranchScope,
    deliveryId: string,
    fileId: string,
  ) {
    const job = await this.requireJob(businessId, deliveryId);
    this.assertBranch(allowedBranchIds, job.branchId.toString());
    this.assertCanRead(job, actor);
    const file = await FileModel.findOne({
      _id: fileId,
      businessId,
      ownerType: "delivery",
      ownerId: job._id,
    });
    if (!file) throw new AppError(ErrorCode.NOT_FOUND, "Proof image was not found");
    return { mime: file.mime, body: await this.storage.read(file.storageKey) };
  }

  private async requireJob(businessId: string, deliveryId: string) {
    const job = await DeliveryModel.findOne({ _id: deliveryId, businessId });
    if (!job) throw new AppError(ErrorCode.NOT_FOUND, "Delivery job was not found");
    return job;
  }

  private assertCanRead(
    job: { assignedMembershipId?: { toString(): string } | null },
    actor: { membershipId: string; permissions: string[] },
  ) {
    if (actor.permissions.includes(Permission.DELIVERY_MANAGE)) return;
    if (job.assignedMembershipId?.toString() === actor.membershipId) return;
    throw new AppError(ErrorCode.NOT_FOUND, "Delivery job was not found");
  }

  private assertCanUpdate(
    job: { assignedMembershipId?: { toString(): string } | null; method: string },
    actor: { membershipId: string; permissions: string[] },
  ) {
    if (actor.permissions.includes(Permission.DELIVERY_MANAGE)) return;
    if (
      actor.permissions.includes(Permission.DELIVERY_UPDATE_ASSIGNED) &&
      job.assignedMembershipId?.toString() === actor.membershipId
    ) {
      return;
    }
    throw new AppError(ErrorCode.FORBIDDEN, "You can update only a delivery assigned to you");
  }

  private assertBranch(allowedBranchIds: BranchScope, branchId: string) {
    if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(branchId)) {
      throw new AppError(ErrorCode.BRANCH_FORBIDDEN, "You do not have access to this branch");
    }
  }

  private pushHistory(
    job: {
      status: string;
      statusHistory: Array<{ from: string; to: string; actorId: unknown; reason?: string; createdAt: Date }>;
    },
    actorId: string,
    to: string,
    reason: string,
  ) {
    job.statusHistory.push({ from: job.status, to, actorId, reason, createdAt: new Date() });
  }

  private toPublic(job: {
    _id: { toString(): string };
    businessId: { toString(): string };
    branchId: { toString(): string };
    orderId: { toString(): string };
    type: string;
    method: string;
    status: string;
    assignedMembershipId?: { toString(): string } | null;
    assignedUserId?: { toString(): string } | null;
    courierName?: string | null;
    courierPhone?: string | null;
    courierReference?: string | null;
    deliveryAddress?: string | null;
    contactName?: string | null;
    contactPhone?: string | null;
    feeMinor: number;
    proofNote?: string | null;
    proofFileId?: { toString(): string } | null;
    failReason?: string | null;
    returnReason?: string | null;
    completedAt?: Date | null;
    statusHistory?: Array<{
      from: string;
      to: string;
      actorId: { toString(): string };
      reason?: string | null;
      createdAt: Date;
    }>;
    createdAt?: Date;
  }) {
    return {
      id: job._id.toString(),
      businessId: job.businessId.toString(),
      branchId: job.branchId.toString(),
      orderId: job.orderId.toString(),
      type: job.type,
      method: job.method,
      status: job.status,
      assignedMembershipId: job.assignedMembershipId?.toString() ?? null,
      assignedUserId: job.assignedUserId?.toString() ?? null,
      courierName: job.courierName ?? null,
      courierPhone: job.courierPhone ?? null,
      courierReference: courierOrNull(job.courierReference),
      deliveryAddress: job.deliveryAddress ?? null,
      contactName: job.contactName ?? null,
      contactPhone: job.contactPhone ?? null,
      feeMinor: job.feeMinor,
      proofNote: job.proofNote ?? null,
      proofFileId: job.proofFileId?.toString() ?? null,
      failReason: job.failReason ?? null,
      returnReason: job.returnReason ?? null,
      completedAt: job.completedAt ?? null,
      statusHistory: (job.statusHistory ?? []).map((entry) => ({
        from: entry.from,
        to: entry.to,
        actorId: entry.actorId.toString(),
        reason: entry.reason ?? null,
        createdAt: entry.createdAt,
      })),
      createdAt: job.createdAt ?? null,
    };
  }
}

function courierOrNull(value?: string | null) {
  return value ?? null;
}

import type { ClientSession } from "mongoose";
import { CustomerProfileModel } from "../customers/customer.models.js";
import { CustomerOrderModel } from "../orders/order.models.js";
import { DeliveryModel } from "../delivery/delivery.models.js";
import { recordOutbox } from "./outbox.js";

type OrderLike = {
  _id: { toString(): string };
  businessId: { toString(): string };
  branchId: { toString(): string };
  userId: { toString(): string };
  orderNumber: string;
  status: string;
};

type PaymentLike = {
  _id: { toString(): string };
  businessId: { toString(): string };
  customerId: { toString(): string };
  orderId?: { toString(): string } | null;
  saleId?: { toString(): string } | null;
  status: string;
};

export async function recordOrderChange(order: OrderLike, kind: "created" | "status", session?: ClientSession) {
  const jobQuery = DeliveryModel.findOne({ businessId: order.businessId.toString(), orderId: order._id.toString() });
  const job = session ? await jobQuery.session(session) : await jobQuery;
  const payload: Record<string, unknown> = {
    orderId: order._id.toString(),
    orderNumber: order.orderNumber,
    status: order.status,
    branchId: order.branchId.toString(),
    customerUserId: order.userId.toString(),
    occurredAt: new Date().toISOString(),
    ...(job?.assignedUserId ? { assignedUserId: job.assignedUserId.toString() } : {}),
  };
  const types = kind === "created" ? ["order.created"] : ["order.status_changed"];
  if (order.status === "ready") types.push("order.ready");
  if (order.status === "out_for_delivery") types.push("order.out_for_delivery");
  if (order.status === "completed") types.push("order.delivered");
  types.push("dashboard.counters_changed");
  for (const type of types) {
    await recordOutbox({ businessId: order.businessId.toString(), type, payload }, session);
  }
}

export async function recordPaymentChange(payment: PaymentLike, session?: ClientSession) {
  const profileQuery = CustomerProfileModel.findById(payment.customerId.toString());
  const profile = session ? await profileQuery.session(session) : await profileQuery;
  let branchId: string | undefined;
  let customerUserId = profile?.userId?.toString();
  let orderNumber: string | undefined;
  if (payment.orderId) {
    const orderQuery = CustomerOrderModel.findById(payment.orderId.toString());
    const order = session ? await orderQuery.session(session) : await orderQuery;
    branchId = order?.branchId.toString();
    customerUserId = order?.userId.toString() ?? customerUserId;
    orderNumber = order?.orderNumber;
  }
  const payload: Record<string, unknown> = {
    paymentId: payment._id.toString(),
    status: payment.status,
    occurredAt: new Date().toISOString(),
    ...(payment.orderId ? { orderId: payment.orderId.toString() } : {}),
    ...(payment.saleId ? { saleId: payment.saleId.toString() } : {}),
    ...(branchId ? { branchId } : {}),
    ...(orderNumber ? { orderNumber } : {}),
    ...(customerUserId ? { customerUserId } : {}),
  };
  await recordOutbox(
    { businessId: payment.businessId.toString(), type: "payment.status_changed", payload },
    session,
  );
  await recordOutbox(
    {
      businessId: payment.businessId.toString(),
      type: "dashboard.counters_changed",
      payload: { ...(branchId ? { branchId } : {}), occurredAt: payload.occurredAt },
    },
    session,
  );
}

export async function recordStockChange(
  businessId: string,
  branchId: string,
  variantId: string,
  session?: ClientSession,
) {
  await recordOutbox(
    {
      businessId,
      type: "stock.changed",
      payload: { branchId, variantId, occurredAt: new Date().toISOString() },
    },
    session,
  );
}

export async function recordStaffUpdate(
  businessId: string,
  payload: Record<string, unknown>,
  session?: ClientSession,
) {
  await recordOutbox(
    {
      businessId,
      type: "staff.operational_update",
      payload: { ...payload, occurredAt: new Date().toISOString() },
    },
    session,
  );
}

export async function recordDashboardChange(businessId: string, branchId?: string, session?: ClientSession) {
  await recordOutbox(
    {
      businessId,
      type: "dashboard.counters_changed",
      payload: { ...(branchId ? { branchId } : {}), occurredAt: new Date().toISOString() },
    },
    session,
  );
}

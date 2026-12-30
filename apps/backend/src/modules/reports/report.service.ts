import mongoose from "mongoose";
import { ErrorCode, Permission } from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { AuditLogModel } from "../audit/audit.model.js";
import { ProductModel, ProductVariantModel } from "../catalog/catalog.models.js";
import { CustomerProfileModel } from "../customers/customer.models.js";
import { DeliveryModel } from "../delivery/delivery.models.js";
import { CashSessionModel, ExpenseModel } from "../accounting/accounting.models.js";
import { StockBalanceModel, StockMovementModel } from "../inventory/inventory.models.js";
import { CustomerOrderModel } from "../orders/order.models.js";
import { PaymentModel, RefundModel } from "../payments/payment.models.js";
import { PurchaseOrderModel, SupplierModel } from "../purchasing/purchasing.models.js";
import { SaleModel } from "../sales/sale.models.js";
import type { AccountingService } from "../accounting/accounting.service.js";

export const financialReportKeys = [
  "trial-balance",
  "profit-loss",
  "balance-sheet",
  "cash-flow",
  "receivables",
  "payables",
  "wallet-liability",
  "inventory",
] as const;

export const operationalReportKeys = [
  "sales-summary",
  "sales-detail",
  "sales-channel",
  "sales-by-product",
  "sales-by-category",
  "sales-by-branch",
  "sales-by-staff",
  "purchases",
  "supplier-balances",
  "stock",
  "low-stock",
  "stock-movements",
  "inventory-valuation",
  "orders",
  "payments",
  "refunds",
  "outstanding",
  "expenses",
  "cash-summary",
] as const;

export type ReportFilters = {
  from?: string;
  to?: string;
  branchId?: string;
  productId?: string;
  categoryId?: string;
  customerId?: string;
  supplierId?: string;
  paymentMethod?: string;
};

type TenantScope = {
  businessId: string;
  membershipId: string;
  permissions: string[];
  allowedBranchIds: string[];
};

function parseDateBound(value: string | undefined, endOfDay: boolean) {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "Dates must use YYYY-MM-DD");
  }
  return new Date(`${value}T${endOfDay ? "23:59:59.999" : "00:00:00.000"}Z`);
}

function createdAtFilter(filters: ReportFilters) {
  const from = parseDateBound(filters.from, false);
  const to = parseDateBound(filters.to, true);
  if (!from && !to) return {};
  return {
    createdAt: {
      ...(from ? { $gte: from } : {}),
      ...(to ? { $lte: to } : {}),
    },
  };
}

function quantityNumber(value: { toString(): string } | string | number) {
  return Number(value.toString());
}

export class ReportService {
  constructor(private readonly accounting: AccountingService) {}

  isFinancial(reportKey: string) {
    return (financialReportKeys as readonly string[]).includes(reportKey);
  }

  isOperational(reportKey: string) {
    return (operationalReportKeys as readonly string[]).includes(reportKey);
  }

  async run(tenant: TenantScope, reportKey: string, filters: ReportFilters) {
    this.assertBranch(tenant.allowedBranchIds, filters.branchId);
    if (this.isFinancial(reportKey)) {
      if (!tenant.permissions.includes(Permission.REPORTS_FINANCIAL)) {
        throw new AppError(ErrorCode.FORBIDDEN, "You do not have permission to perform this action");
      }
      return this.accounting.report(tenant.businessId, reportKey, filters);
    }
    if (!this.isOperational(reportKey)) {
      throw new AppError(ErrorCode.NOT_FOUND, "Report was not found");
    }
    if (!tenant.permissions.includes(Permission.REPORTS_OPERATIONAL)) {
      throw new AppError(ErrorCode.FORBIDDEN, "You do not have permission to perform this action");
    }
    return this.operational(tenant, reportKey, filters);
  }

  async dashboard(tenant: TenantScope) {
    const cards: Array<{ key: string; label: string; value: number; unit: "count" | "minor" }> = [];
    const branchFilter = this.branchQuery(tenant.allowedBranchIds);

    if (tenant.permissions.includes(Permission.SALES_READ)) {
      const sales = await SaleModel.find({
        businessId: tenant.businessId,
        status: "completed",
        ...branchFilter,
      });
      cards.push({
        key: "completed-sales",
        label: "Completed POS sales",
        value: sales.length,
        unit: "count",
      });
      cards.push({
        key: "pos-sales-total",
        label: "Completed POS sales total",
        value: sales.reduce((sum, sale) => sum + sale.totalMinor - sale.returnedMinor, 0),
        unit: "minor",
      });
    }

    if (tenant.permissions.includes(Permission.ORDERS_READ)) {
      const pendingOrders = await CustomerOrderModel.countDocuments({
        businessId: tenant.businessId,
        status: { $in: ["pending", "confirmed", "processing", "ready", "out_for_delivery", "partially_fulfilled"] },
        ...branchFilter,
      });
      cards.push({
        key: "open-orders",
        label: "Open customer orders",
        value: pendingOrders,
        unit: "count",
      });
    }

    if (tenant.permissions.includes(Permission.INVENTORY_READ)) {
      const balances = await StockBalanceModel.find({ businessId: tenant.businessId, ...branchFilter });
      const variants = await ProductVariantModel.find({
        businessId: tenant.businessId,
        _id: { $in: balances.map((balance) => balance.variantId) },
      });
      const thresholdByVariant = new Map(
        variants.map((variant) => [variant._id.toString(), variant.lowStockThreshold?.toString() ?? null]),
      );
      const lowStock = balances.filter((balance) => {
        const threshold = thresholdByVariant.get(balance.variantId.toString());
        if (!threshold) return false;
        return quantityNumber(balance.available) <= Number(threshold);
      }).length;
      cards.push({ key: "low-stock", label: "Low or empty stock rows", value: lowStock, unit: "count" });
    }

    if (tenant.permissions.includes(Permission.DELIVERY_READ)) {
      const openDeliveries = await DeliveryModel.countDocuments({
        businessId: tenant.businessId,
        status: { $nin: ["completed", "returned", "cancelled"] },
        ...branchFilter,
        ...(tenant.permissions.includes(Permission.DELIVERY_MANAGE)
          ? {}
          : { assignedMembershipId: tenant.membershipId }),
      });
      cards.push({ key: "open-deliveries", label: "Open delivery jobs", value: openDeliveries, unit: "count" });
    }

    if (tenant.permissions.includes(Permission.PAYMENTS_READ)) {
      const pendingPayments = await PaymentModel.countDocuments({
        businessId: tenant.businessId,
        status: "pending",
      });
      cards.push({ key: "pending-payments", label: "Pending payments", value: pendingPayments, unit: "count" });
    }

    if (tenant.permissions.includes(Permission.CUSTOMERS_READ)) {
      const customers = await CustomerProfileModel.find({ businessId: tenant.businessId });
      cards.push({
        key: "receivables",
        label: "Customer receivables",
        value: customers.reduce((sum, customer) => sum + customer.receivableMinor, 0),
        unit: "minor",
      });
    }

    if (tenant.permissions.includes(Permission.REPORTS_FINANCIAL)) {
      const profit = (await this.accounting.report(tenant.businessId, "profit-loss")) as {
        revenueMinor: number;
        expenseMinor: number;
        profitMinor?: number;
      };
      cards.push({ key: "revenue", label: "Posted revenue", value: profit.revenueMinor, unit: "minor" });
      cards.push({ key: "expenses", label: "Posted expenses and COGS", value: profit.expenseMinor, unit: "minor" });
      cards.push({
        key: "profit",
        label: "Posted profit",
        value: profit.profitMinor ?? profit.revenueMinor - profit.expenseMinor,
        unit: "minor",
      });
    }

    return {
      pendingIncluded: false,
      inclusion:
        "Dashboard figures use completed POS sales, open orders, current stock, and posted journals. Unfulfilled order totals are not counted as sales.",
      cards,
    };
  }

  async listAudit(businessId: string) {
    const rows = await AuditLogModel.find({ businessId }).sort({ createdAt: -1 }).limit(200);
    return rows.map((row) => ({
      id: row._id.toString(),
      actorId: row.actorId.toString(),
      action: row.action,
      entityType: row.entityType,
      entityId: row.entityId,
      summary: row.summary,
      requestId: row.requestId ?? null,
      createdAt: row.createdAt,
    }));
  }

  private async operational(tenant: TenantScope, reportKey: string, filters: ReportFilters) {
    const base = {
      key: reportKey,
      kind: "operational" as const,
      filters,
    };

    if (reportKey === "sales-summary" || reportKey === "sales-detail" || reportKey === "sales-channel") {
      return { ...base, ...(await this.salesReports(tenant, reportKey, filters)) };
    }
    if (reportKey.startsWith("sales-by-")) {
      return { ...base, ...(await this.salesBreakdown(tenant, reportKey, filters)) };
    }
    if (reportKey === "purchases") return { ...base, ...(await this.purchases(tenant, filters)) };
    if (reportKey === "supplier-balances") return { ...base, ...(await this.supplierBalances(tenant.businessId, filters)) };
    if (reportKey === "stock" || reportKey === "low-stock" || reportKey === "inventory-valuation") {
      return { ...base, ...(await this.stockReports(tenant, reportKey, filters)) };
    }
    if (reportKey === "stock-movements") return { ...base, ...(await this.stockMovements(tenant, filters)) };
    if (reportKey === "orders") return { ...base, ...(await this.orders(tenant, filters)) };
    if (reportKey === "payments") return { ...base, ...(await this.payments(tenant.businessId, filters)) };
    if (reportKey === "refunds") return { ...base, ...(await this.refunds(tenant.businessId, filters)) };
    if (reportKey === "outstanding") return { ...base, ...(await this.outstanding(tenant.businessId, filters)) };
    if (reportKey === "expenses") return { ...base, ...(await this.expenses(tenant, filters)) };
    if (reportKey === "cash-summary") return { ...base, ...(await this.cashSummary(tenant, filters)) };
    throw new AppError(ErrorCode.NOT_FOUND, "Report was not found");
  }

  private async salesReports(tenant: TenantScope, reportKey: string, filters: ReportFilters) {
    const sales = await this.completedSales(tenant, filters);
    const orders = await this.postedOrders(tenant, filters);
    const posTotalMinor = sales.reduce((sum, sale) => sum + sale.totalMinor - sale.returnedMinor, 0);
    const onlinePostedMinor = orders.reduce((sum, order) => sum + order.postedMinor, 0);

    if (reportKey === "sales-summary") {
      return {
        pendingIncluded: false,
        inclusion: "Completed POS sales after returns, plus posted/fulfilled customer-order amounts. Pending orders are excluded.",
        totals: {
          posCount: sales.length,
          onlinePostedCount: orders.length,
          posTotalMinor,
          onlinePostedMinor,
          combinedPostedMinor: posTotalMinor + onlinePostedMinor,
        },
        rows: [],
      };
    }

    if (reportKey === "sales-channel") {
      return {
        pendingIncluded: false,
        inclusion: "Manual POS sales versus posted online order amounts. Unfulfilled orders are excluded.",
        rows: [
          { channel: "manual_pos", count: sales.length, amountMinor: posTotalMinor },
          { channel: "online_order", count: orders.length, amountMinor: onlinePostedMinor },
        ],
        totals: { combinedPostedMinor: posTotalMinor + onlinePostedMinor },
      };
    }

    return {
      pendingIncluded: false,
      inclusion: "Completed POS sale documents and customer orders with posted fulfilment amounts.",
      rows: [
        ...sales.map((sale) => ({
          source: "pos",
          id: sale._id.toString(),
          number: sale.receiptNumber,
          branchId: sale.branchId.toString(),
          customerId: sale.customerId?.toString() ?? null,
          staffId: sale.cashierId.toString(),
          status: sale.status,
          amountMinor: sale.totalMinor - sale.returnedMinor,
          createdAt: sale.createdAt,
        })),
        ...orders.map((order) => ({
          source: "order",
          id: order._id.toString(),
          number: order.orderNumber,
          branchId: order.branchId.toString(),
          customerId: order.customerId.toString(),
          staffId: null,
          status: order.status,
          amountMinor: order.postedMinor,
          createdAt: order.createdAt,
        })),
      ],
    };
  }

  private async salesBreakdown(tenant: TenantScope, reportKey: string, filters: ReportFilters) {
    const sales = await this.completedSales(tenant, filters);
    const orders = await this.postedOrders(tenant, filters);
    const products = await ProductModel.find({ businessId: tenant.businessId });
    const productById = new Map(products.map((product) => [product._id.toString(), product]));

    if (reportKey === "sales-by-branch") {
      const totals = new Map<string, number>();
      for (const sale of sales) {
        const key = sale.branchId.toString();
        totals.set(key, (totals.get(key) ?? 0) + sale.totalMinor - sale.returnedMinor);
      }
      for (const order of orders) {
        const key = order.branchId.toString();
        totals.set(key, (totals.get(key) ?? 0) + order.postedMinor);
      }
      return {
        pendingIncluded: false,
        inclusion: "Posted POS and fulfilled order amounts grouped by branch.",
        rows: [...totals.entries()].map(([branchId, amountMinor]) => ({ branchId, amountMinor })),
      };
    }

    if (reportKey === "sales-by-staff") {
      const totals = new Map<string, number>();
      for (const sale of sales) {
        const key = sale.cashierId.toString();
        totals.set(key, (totals.get(key) ?? 0) + sale.totalMinor - sale.returnedMinor);
      }
      return {
        pendingIncluded: false,
        inclusion: "Completed POS sales grouped by cashier. Online orders have no cashier and are excluded from this report.",
        rows: [...totals.entries()].map(([staffId, amountMinor]) => ({ staffId, amountMinor })),
      };
    }

    const productTotals = new Map<string, { quantity: number; amountMinor: number }>();
    for (const sale of sales) {
      for (const line of sale.lines) {
        if (filters.productId && line.productId.toString() !== filters.productId) continue;
        const product = productById.get(line.productId.toString());
        if (filters.categoryId && product?.categoryId?.toString() !== filters.categoryId) continue;
        const current = productTotals.get(line.productId.toString()) ?? { quantity: 0, amountMinor: 0 };
        current.quantity += quantityNumber(line.quantity) - quantityNumber(line.returnedQuantity);
        current.amountMinor += line.lineTotalMinor;
        productTotals.set(line.productId.toString(), current);
      }
    }
    for (const order of orders) {
      for (const line of order.lines) {
        if (filters.productId && line.productId.toString() !== filters.productId) continue;
        const product = productById.get(line.productId.toString());
        if (filters.categoryId && product?.categoryId?.toString() !== filters.categoryId) continue;
        const fulfilled = quantityNumber(line.fulfilledQuantity);
        if (fulfilled <= 0) continue;
        const current = productTotals.get(line.productId.toString()) ?? { quantity: 0, amountMinor: 0 };
        current.quantity += fulfilled;
        current.amountMinor += line.postedMinor;
        productTotals.set(line.productId.toString(), current);
      }
    }

    if (reportKey === "sales-by-product") {
      return {
        pendingIncluded: false,
        inclusion: "Fulfilled POS and order quantities. Unfulfilled reserved quantities are excluded.",
        rows: [...productTotals.entries()].map(([productId, row]) => ({
          productId,
          name: productById.get(productId)?.name ?? productId,
          ...row,
        })),
      };
    }

    const categoryTotals = new Map<string, { quantity: number; amountMinor: number }>();
    for (const [productId, row] of productTotals.entries()) {
      const categoryId = productById.get(productId)?.categoryId?.toString() ?? "uncategorized";
      const current = categoryTotals.get(categoryId) ?? { quantity: 0, amountMinor: 0 };
      current.quantity += row.quantity;
      current.amountMinor += row.amountMinor;
      categoryTotals.set(categoryId, current);
    }
    return {
      pendingIncluded: false,
      inclusion: "Fulfilled POS and order quantities grouped by product category.",
      rows: [...categoryTotals.entries()].map(([categoryId, row]) => ({ categoryId, ...row })),
    };
  }

  private async purchases(tenant: TenantScope, filters: ReportFilters) {
    const purchases = await PurchaseOrderModel.find({
      businessId: tenant.businessId,
      ...this.branchQuery(tenant.allowedBranchIds, filters.branchId),
      ...createdAtFilter(filters),
      ...(filters.supplierId ? { supplierId: filters.supplierId } : {}),
    }).sort({ createdAt: -1 });
    return {
      pendingIncluded: true,
      inclusion: "Purchase documents of every status. Received value is shown separately from ordered totals.",
      rows: purchases.map((purchase) => ({
        id: purchase._id.toString(),
        supplierId: purchase.supplierId.toString(),
        branchId: purchase.branchId.toString(),
        status: purchase.status,
        totalMinor: purchase.totalMinor,
        receivedValueMinor: purchase.receivedValueMinor,
        paidMinor: purchase.paidMinor,
        createdAt: purchase.createdAt,
      })),
      totals: {
        orderedMinor: purchases.reduce((sum, purchase) => sum + purchase.totalMinor, 0),
        receivedMinor: purchases.reduce((sum, purchase) => sum + purchase.receivedValueMinor, 0),
      },
    };
  }

  private async supplierBalances(businessId: string, filters: ReportFilters) {
    const suppliers = await SupplierModel.find({
      businessId,
      ...(filters.supplierId ? { _id: filters.supplierId } : {}),
    }).sort({ name: 1 });
    return {
      pendingIncluded: false,
      inclusion: "Current supplier payable balances after receipts, payments, returns, and adjustments.",
      rows: suppliers.map((supplier) => ({
        id: supplier._id.toString(),
        name: supplier.name,
        balanceMinor: supplier.balanceMinor,
      })),
      totals: { balanceMinor: suppliers.reduce((sum, supplier) => sum + supplier.balanceMinor, 0) },
    };
  }

  private async stockReports(tenant: TenantScope, reportKey: string, filters: ReportFilters) {
    const balances = await StockBalanceModel.find({
      businessId: tenant.businessId,
      ...this.branchQuery(tenant.allowedBranchIds, filters.branchId),
      ...(filters.productId
        ? {
            variantId: {
              $in: (
                await ProductVariantModel.find({ businessId: tenant.businessId, productId: filters.productId })
              ).map((variant) => variant._id),
            },
          }
        : {}),
    });
    const variants = await ProductVariantModel.find({
      businessId: tenant.businessId,
      _id: { $in: balances.map((balance) => balance.variantId) },
    });
    const products = await ProductModel.find({
      businessId: tenant.businessId,
      _id: { $in: variants.map((variant) => variant.productId) },
    });
    const variantById = new Map(variants.map((variant) => [variant._id.toString(), variant]));
    const productById = new Map(products.map((product) => [product._id.toString(), product]));

    const rows = balances
      .map((balance) => {
        const variant = variantById.get(balance.variantId.toString());
        const product = variant ? productById.get(variant.productId.toString()) : undefined;
        if (filters.categoryId && product?.categoryId?.toString() !== filters.categoryId) return null;
        const threshold = variant?.lowStockThreshold?.toString() ?? null;
        const available = quantityNumber(balance.available);
        const lowStock = Boolean(threshold && available <= Number(threshold));
        return {
          branchId: balance.branchId.toString(),
          variantId: balance.variantId.toString(),
          productId: variant?.productId.toString() ?? null,
          sku: variant?.sku ?? null,
          name: product?.name ?? null,
          onHand: balance.onHand.toString(),
          reserved: balance.reserved.toString(),
          available: balance.available.toString(),
          avgCostMinor: balance.avgCostMinor,
          valueMinor: Math.round(quantityNumber(balance.onHand) * balance.avgCostMinor),
          lowStock,
        };
      })
      .filter((row): row is NonNullable<typeof row> => Boolean(row));

    if (reportKey === "low-stock") {
      const lowRows = rows.filter((row) => row.lowStock || Number(row.available) <= 0);
      return {
        pendingIncluded: false,
        inclusion: "Current available stock. Reserved quantities are excluded from available.",
        rows: lowRows,
      };
    }
    if (reportKey === "inventory-valuation") {
      return {
        pendingIncluded: false,
        inclusion: "On-hand quantity multiplied by moving weighted average cost.",
        rows,
        totals: { valueMinor: rows.reduce((sum, row) => sum + row.valueMinor, 0) },
      };
    }
    return {
      pendingIncluded: false,
      inclusion: "Current on-hand, reserved, and available quantities.",
      rows,
    };
  }

  private async stockMovements(tenant: TenantScope, filters: ReportFilters) {
    const movements = await StockMovementModel.find({
      businessId: tenant.businessId,
      ...this.branchQuery(tenant.allowedBranchIds, filters.branchId),
      ...createdAtFilter(filters),
    })
      .sort({ createdAt: -1 })
      .limit(500);
    return {
      pendingIncluded: false,
      inclusion: "Posted stock ledger movements, including adjustments, damage, and loss.",
      rows: movements.map((movement) => ({
        id: movement._id.toString(),
        branchId: movement.branchId.toString(),
        variantId: movement.variantId.toString(),
        type: movement.type,
        quantity: movement.quantity.toString(),
        reason: movement.reason ?? null,
        createdAt: movement.createdAt,
      })),
    };
  }

  private async orders(tenant: TenantScope, filters: ReportFilters) {
    const orders = await CustomerOrderModel.find({
      businessId: tenant.businessId,
      ...this.branchQuery(tenant.allowedBranchIds, filters.branchId),
      ...createdAtFilter(filters),
      ...(filters.customerId ? { customerId: filters.customerId } : {}),
    }).sort({ createdAt: -1 });
    return {
      pendingIncluded: true,
      inclusion: "All order statuses are listed. postedMinor is the fulfilled amount; totalMinor includes unfulfilled lines.",
      rows: orders.map((order) => ({
        id: order._id.toString(),
        orderNumber: order.orderNumber,
        status: order.status,
        branchId: order.branchId.toString(),
        customerId: order.customerId.toString(),
        totalMinor: order.totalMinor,
        postedMinor: order.postedMinor,
        createdAt: order.createdAt,
      })),
    };
  }

  private async payments(businessId: string, filters: ReportFilters) {
    const filter: Record<string, unknown> = { businessId, ...createdAtFilter(filters) };
    if (filters.customerId) filter.customerId = filters.customerId;
    if (filters.paymentMethod) filter.method = filters.paymentMethod;
    const payments = await PaymentModel.find(filter).sort({ createdAt: -1 });
    return {
      pendingIncluded: true,
      inclusion: "Pending payments are listed and are not treated as collected until status is paid.",
      rows: payments.map((payment) => ({
        id: payment._id.toString(),
        customerId: payment.customerId.toString(),
        method: payment.method,
        status: payment.status,
        amountMinor: payment.amountMinor,
        refundedMinor: payment.refundedMinor,
        createdAt: payment.createdAt,
      })),
      totals: {
        paidMinor: payments
          .filter((payment) => payment.status === "paid" || payment.status === "partially_refunded")
          .reduce((sum, payment) => sum + payment.amountMinor - payment.refundedMinor, 0),
      },
    };
  }

  private async refunds(businessId: string, filters: ReportFilters) {
    const filter: Record<string, unknown> = { businessId, ...createdAtFilter(filters) };
    if (filters.customerId) filter.customerId = filters.customerId;
    if (filters.paymentMethod) filter.method = filters.paymentMethod;
    const refunds = await RefundModel.find(filter).sort({ createdAt: -1 });
    return {
      pendingIncluded: false,
      inclusion: "Posted refunds only.",
      rows: refunds.map((refund) => ({
        id: refund._id.toString(),
        paymentId: refund.paymentId.toString(),
        method: refund.method,
        amountMinor: refund.amountMinor,
        reason: refund.reason,
        createdAt: refund.createdAt,
      })),
      totals: { refundedMinor: refunds.reduce((sum, refund) => sum + refund.amountMinor, 0) },
    };
  }

  private async outstanding(businessId: string, filters: ReportFilters) {
    const customers = await CustomerProfileModel.find({
      businessId,
      receivableMinor: { $gt: 0 },
      ...(filters.customerId ? { _id: filters.customerId } : {}),
    }).sort({ receivableMinor: -1 });
    return {
      pendingIncluded: false,
      inclusion: "Current customer receivable balances. Wallet balances are separate and are not netted here.",
      rows: customers.map((customer) => ({
        id: customer._id.toString(),
        name: customer.name,
        receivableMinor: customer.receivableMinor,
      })),
      totals: { receivableMinor: customers.reduce((sum, customer) => sum + customer.receivableMinor, 0) },
    };
  }

  private async expenses(tenant: TenantScope, filters: ReportFilters) {
    const expenses = await ExpenseModel.find({
      businessId: tenant.businessId,
      ...this.branchQuery(tenant.allowedBranchIds, filters.branchId),
      ...(filters.from || filters.to
        ? {
            incurredOn: {
              ...(filters.from ? { $gte: filters.from } : {}),
              ...(filters.to ? { $lte: filters.to } : {}),
            },
          }
        : {}),
    }).sort({ incurredOn: -1 });
    return {
      pendingIncluded: false,
      inclusion: "Posted expenses.",
      rows: expenses.map((expense) => ({
        id: expense._id.toString(),
        branchId: expense.branchId.toString(),
        categoryId: expense.categoryId.toString(),
        amountMinor: expense.amountMinor,
        paymentAccount: expense.paymentAccount,
        incurredOn: expense.incurredOn,
      })),
      totals: { amountMinor: expenses.reduce((sum, expense) => sum + expense.amountMinor, 0) },
    };
  }

  private async cashSummary(tenant: TenantScope, filters: ReportFilters) {
    const sessions = await CashSessionModel.find({
      businessId: tenant.businessId,
      ...this.branchQuery(tenant.allowedBranchIds, filters.branchId),
      ...createdAtFilter(filters),
    }).sort({ openedAt: -1 });
    return {
      pendingIncluded: false,
      inclusion: "Cash sessions and closing variance. Bank movements are outside this cash-session report.",
      rows: sessions.map((session) => ({
        id: session._id.toString(),
        branchId: session.branchId.toString(),
        status: session.status,
        openingFloatMinor: session.openingFloatMinor,
        expectedCashMinor: session.expectedCashMinor ?? null,
        countedCashMinor: session.countedCashMinor ?? null,
        varianceMinor: session.varianceMinor ?? null,
        openedAt: session.openedAt,
        closedAt: session.closedAt ?? null,
      })),
    };
  }

  private async completedSales(tenant: TenantScope, filters: ReportFilters) {
    return SaleModel.find({
      businessId: tenant.businessId,
      status: "completed",
      ...this.branchQuery(tenant.allowedBranchIds, filters.branchId),
      ...createdAtFilter(filters),
      ...(filters.customerId ? { customerId: filters.customerId } : {}),
    });
  }

  private async postedOrders(tenant: TenantScope, filters: ReportFilters) {
    return CustomerOrderModel.find({
      businessId: tenant.businessId,
      postedMinor: { $gt: 0 },
      ...this.branchQuery(tenant.allowedBranchIds, filters.branchId),
      ...createdAtFilter(filters),
      ...(filters.customerId ? { customerId: filters.customerId } : {}),
    });
  }

  private branchQuery(allowedBranchIds: string[], branchId?: string) {
    if (branchId) return { branchId };
    if (allowedBranchIds.length > 0) {
      return { branchId: { $in: allowedBranchIds.map((id) => new mongoose.Types.ObjectId(id)) } };
    }
    return {};
  }

  private assertBranch(allowedBranchIds: string[], branchId?: string) {
    if (!branchId) return;
    if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(branchId)) {
      throw new AppError(ErrorCode.BRANCH_FORBIDDEN, "You do not have access to this branch");
    }
  }
}

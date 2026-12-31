export type NavItem = {
  to: string;
  label: string;
  permission?: string | string[];
  group?: "main" | "more";
};

export const navItems: NavItem[] = [
  { to: "/", label: "Dashboard", group: "main" },
  { to: "/pos", label: "Sales", permission: "pos.sell", group: "main" },
  { to: "/orders", label: "Orders", permission: "orders.read", group: "main" },
  { to: "/inventory", label: "Inventory", permission: "inventory.read", group: "main" },
  { to: "/catalogue", label: "Catalogue", permission: "catalog.manage", group: "main" },
  { to: "/customers", label: "Customers", permission: "customers.read", group: "main" },
  { to: "/reports", label: "Reports", permission: ["reports.operational", "reports.financial"], group: "main" },
  { to: "/settings", label: "Settings", permission: "business.settings.read", group: "main" },
  { to: "/sales", label: "Sale history", permission: "sales.read", group: "more" },
  { to: "/staff", label: "Staff", permission: "staff.read", group: "more" },
  { to: "/branches", label: "Branches", permission: "business.settings.read", group: "more" },
  { to: "/purchasing", label: "Purchasing", permission: ["purchases.read", "suppliers.manage"], group: "more" },
  { to: "/wallets", label: "Wallets", permission: "wallet.read", group: "more" },
  { to: "/payments", label: "Payments", permission: "payments.read", group: "more" },
  { to: "/delivery", label: "Delivery", permission: ["delivery.read", "delivery.manage", "delivery.update_assigned"], group: "more" },
  { to: "/expenses", label: "Expenses", permission: "expenses.manage", group: "more" },
  { to: "/cash", label: "Cash", permission: "cash.session.manage", group: "more" },
  { to: "/accounting", label: "Accounting", permission: "accounting.read", group: "more" },
  { to: "/notifications", label: "Notifications", group: "more" },
  { to: "/audit", label: "Audit", permission: "audit.read", group: "more" },
];

export function canUse(permissions: string[], required?: string | string[]) {
  if (!required) return true;
  const keys = Array.isArray(required) ? required : [required];
  return keys.some((key) => permissions.includes(key));
}

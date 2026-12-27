export type NavItem = {
  to: string;
  label: string;
  permission?: string | string[];
};

export const navItems: NavItem[] = [
  { to: "/", label: "Dashboard" },
  { to: "/settings", label: "Settings", permission: "business.settings.read" },
  { to: "/branches", label: "Branches", permission: "business.settings.read" },
  { to: "/staff", label: "Staff", permission: "staff.read" },
  { to: "/catalogue", label: "Catalogue", permission: "catalog.read" },
  { to: "/inventory", label: "Inventory", permission: "inventory.read" },
  { to: "/purchasing", label: "Purchasing", permission: ["purchases.read", "suppliers.manage"] },
  { to: "/pos", label: "POS", permission: "pos.sell" },
  { to: "/sales", label: "Sales", permission: "sales.read" },
  { to: "/orders", label: "Orders", permission: "orders.read" },
  { to: "/customers", label: "Customers", permission: "customers.read" },
  { to: "/wallets", label: "Wallets", permission: "wallet.read" },
  { to: "/payments", label: "Payments", permission: "payments.read" },
  { to: "/delivery", label: "Delivery", permission: ["delivery.read", "delivery.update_assigned"] },
  { to: "/expenses", label: "Expenses", permission: "expenses.manage" },
  { to: "/cash", label: "Cash", permission: "cash.session.manage" },
  { to: "/accounting", label: "Accounting", permission: "accounting.read" },
  { to: "/reports", label: "Reports", permission: ["reports.operational", "reports.financial"] },
  { to: "/notifications", label: "Notifications" },
  { to: "/audit", label: "Audit", permission: "audit.read" },
];

export function canUse(permissions: string[], required?: string | string[]) {
  if (!required) return true;
  const keys = Array.isArray(required) ? required : [required];
  return keys.some((key) => permissions.includes(key));
}

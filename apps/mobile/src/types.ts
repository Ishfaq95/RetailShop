export type PublicUser = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
};

export type ShopBranch = {
  id: string;
  name: string;
  code: string;
  address: string | null;
};

export type PublicShopListItem = {
  id: string;
  name: string;
  slug: string;
  currency: string;
  branches: Array<{ id: string; name: string; address: string | null }>;
};

export type PublicShop = {
  id: string;
  name: string;
  slug: string;
  currency: string;
  stockVisibility: string;
  taxRateBps: number;
  branches: ShopBranch[];
};

export type PublicCategory = {
  id: string;
  name: string;
};

export type PublicStock = {
  visibility: string;
  available?: string;
  status?: string;
};

export type PublicVariant = {
  id: string;
  sku: string;
  defaultPriceMinor: number;
  stock?: PublicStock;
};

export type PublicProduct = {
  id: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  images: Array<{ fileId: string; url: string }>;
  variants: PublicVariant[];
};

export type CartLine = {
  variantId: string;
  quantity: string;
  unitId: string | null;
};

export type Cart = {
  businessId: string;
  branchId: string | null;
  lines: CartLine[];
};

export type CustomerOrder = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  fulfilmentType: string;
  paymentIntent: string;
  deliveryAddress: string | null;
  totalMinor: number;
  expiresAt: string | null;
  lines: Array<{
    id: string;
    name: string;
    sku: string;
    quantity: string;
    reservedQuantity: string;
    fulfilledQuantity: string;
    lineTotalMinor: number;
  }>;
};

export type ShopAccount = {
  id: string;
  name: string;
  receivableMinor: number;
  walletMinor: number;
};

export type Membership = {
  id: string;
  businessId: string;
  status: string;
  roleIds: string[];
  branchIds: string[];
  business: { id: string; name: string; slug: string; status: string } | null;
};

export type MeResponse = {
  user: PublicUser;
  customer: boolean;
  memberships: Membership[];
};

export type Access = {
  businessId: string;
  membershipId: string;
  permissions: string[];
  allowedBranchIds: string[];
  businessStatus: string;
};

export type DashboardCard = {
  key: string;
  label: string;
  value: number;
  unit: "count" | "minor";
};

export type Dashboard = {
  pendingIncluded: boolean;
  inclusion: string;
  cards: DashboardCard[];
};

export type StaffOrderLine = {
  id: string;
  name: string;
  sku: string;
  quantity: string;
  reservedQuantity: string;
  fulfilledQuantity: string;
  cancelledQuantity: string;
  lineTotalMinor: number;
};

export type StaffOrder = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  fulfilmentType: string;
  paymentIntent: string;
  deliveryAddress: string | null;
  totalMinor: number;
  postedMinor: number;
  lines: StaffOrderLine[];
};

export type StockBalance = {
  id: string;
  branchId: string;
  variantId: string;
  onHand: string;
  reserved: string;
  available: string;
  lowStock: boolean;
};

export type StaffProduct = {
  id: string;
  name: string;
  variants: Array<{ id: string; sku: string }>;
};

export type Branch = {
  id: string;
  name: string;
  code: string;
};

export type DeliveryJob = {
  id: string;
  orderId: string;
  type: string;
  method: string;
  status: string;
  assignedMembershipId: string | null;
  courierName: string | null;
  deliveryAddress: string | null;
  contactName: string | null;
  contactPhone: string | null;
  proofNote: string | null;
  failReason: string | null;
};

export type StaffMember = {
  id: string;
  status: string;
  user: { id: string; name: string } | null;
  roles: Array<{ id: string; name: string }>;
};

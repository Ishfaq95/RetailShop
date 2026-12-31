export type PublicUser = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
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
  shopPath: string;
  currency: string;
  stockVisibility: string;
  taxRateBps: number;
  delivery: {
    pickupEnabled: boolean;
    deliveryEnabled: boolean;
    feeMinor: number;
    freeAboveMinor: number | null;
  };
  payments: {
    jazzcash: boolean;
    easypaisa: boolean;
  };
  branches: Array<{ id: string; name: string; code: string; address: string | null }>;
};

export type ShopAccount = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  receivableMinor: number;
  walletMinor: number;
};

export type CustomerShopWallet = {
  businessId: string;
  shopName: string;
  slug: string;
  receivableMinor: number;
  walletMinor: number;
};

export type PublicCategory = {
  id: string;
  name: string;
};

export type PublicProduct = {
  id: string;
  name: string;
  description: string | null;
  categoryId: string | null;
  images: Array<{ fileId: string; url: string }>;
  variants: Array<{
    id: string;
    sku: string;
    defaultPriceMinor: number;
    stock?: { visibility: string; available?: string; status?: string };
  }>;
};

export type Cart = {
  businessId: string;
  branchId: string | null;
  lines: Array<{ variantId: string; quantity: string; unitId: string | null }>;
};

export type CustomerOrder = {
  id: string;
  orderNumber: string;
  status: string;
  paymentStatus: string;
  fulfilmentType: string;
  paymentIntent: string;
  deliveryAddress: string | null;
  deliveryContactName: string | null;
  deliveryContactPhone: string | null;
  deliveryFeeMinor: number;
  note: string | null;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  expiresAt: string | null;
  statusHistory: Array<{
    from: string;
    to: string;
    reason: string | null;
    createdAt: string;
  }>;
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

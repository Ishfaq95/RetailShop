export type PublicUser = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  status: string;
  platformRole: string;
};

export type Membership = {
  id: string;
  businessId: string;
  status: string;
  roleIds: string[];
  branchIds: string[];
  business: { id: string; name: string; slug: string; status: string } | null;
};

export type Access = {
  businessId: string;
  membershipId: string;
  permissions: string[];
  allowedBranchIds: string[];
  businessStatus: string;
};

export type Branch = {
  id: string;
  name: string;
  code: string;
  address: string | null;
  status: string;
};

export type Business = {
  id: string;
  name: string;
  slug: string;
  status: string;
  shopPath: string;
  settings: {
    currency: string;
    timezone: string;
    reservationMinutes: number;
    stockVisibility: string;
    allowNegativeStock: boolean;
    taxRateBps: number;
    delivery: {
      pickupEnabled: boolean;
      deliveryEnabled: boolean;
      feeMinor: number;
      freeAboveMinor: number | null;
    };
  };
};

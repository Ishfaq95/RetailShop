import type { BranchDocument } from "./branch.model.js";
import type { BusinessDocument } from "./business.model.js";
import type { MembershipDocument } from "./membership.model.js";

export function toPublicBusiness(business: BusinessDocument) {
  return {
    id: business._id.toString(),
    name: business.name,
    slug: business.slug,
    status: business.status,
    shopPath: `/shop/${business.slug}`,
    settings: {
      currency: business.settings?.currency ?? "PKR",
      timezone: business.settings?.timezone ?? "Asia/Karachi",
      reservationMinutes: business.settings?.reservationMinutes ?? 30,
      stockVisibility: business.settings?.stockVisibility ?? "availability",
      allowNegativeStock: business.settings?.allowNegativeStock ?? false,
      taxRateBps: business.settings?.taxRateBps ?? 0,
      delivery: {
        pickupEnabled: business.settings?.delivery?.pickupEnabled ?? true,
        deliveryEnabled: business.settings?.delivery?.deliveryEnabled ?? true,
        feeMinor: business.settings?.delivery?.feeMinor ?? 0,
        freeAboveMinor: business.settings?.delivery?.freeAboveMinor ?? null,
      },
    },
  };
}

export function toPublicBranch(branch: BranchDocument) {
  return {
    id: branch._id.toString(),
    businessId: branch.businessId.toString(),
    name: branch.name,
    code: branch.code,
    address: branch.address ?? null,
    status: branch.status,
  };
}

export function toPublicMembership(membership: MembershipDocument, business?: BusinessDocument | null) {
  return {
    id: membership._id.toString(),
    businessId: membership.businessId.toString(),
    status: membership.status,
    roleIds: membership.roleIds.map((roleId) => roleId.toString()),
    branchIds: membership.branchIds.map((branchId) => branchId.toString()),
    business: business
      ? {
          id: business._id.toString(),
          name: business.name,
          slug: business.slug,
          status: business.status,
        }
      : null,
  };
}

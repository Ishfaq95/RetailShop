import {
  ErrorCode,
  DefaultRoleName,
  type CreateBranchInput,
  type OnboardBusinessInput,
  type UpdateBranchInput,
  type UpdateBusinessSettingsInput,
} from "@retail/shared";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import { escapeRegex } from "../../http/pagination.js";
import { SessionModel } from "../auth/session.model.js";
import { AuditLogModel } from "../audit/audit.model.js";
import { BranchModel } from "./branch.model.js";
import { toPublicBranch, toPublicBusiness, toPublicMembership } from "./business.mapper.js";
import { BusinessModel } from "./business.model.js";
import { MembershipModel } from "./membership.model.js";
import { RoleModel } from "./role.model.js";
import { slugify } from "./slug.js";
import { RoleService } from "../staff/role.service.js";
import type { AccountingService } from "../accounting/accounting.service.js";

export class BusinessService {
  constructor(
    private readonly roleService = new RoleService(),
    private readonly accounting?: AccountingService,
  ) {}

  async onboard(userId: string, sessionId: string, input: OnboardBusinessInput, requestId: string) {
    const slug = await this.allocateSlug(input.slug ?? slugify(input.name));

    const result = await withTransaction(async (session) => {
      const [business] = await BusinessModel.create(
        [
          {
            name: input.name,
            slug,
            status: "active",
          },
        ],
        { session },
      );
      if (!business) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create business");
      }

      await this.roleService.ensureDefaultRoles(business._id.toString(), session);
      await this.accounting?.ensureChart(business._id.toString(), session);
      const ownerRole = await RoleModel.findOne({
        businessId: business._id,
        name: DefaultRoleName.OWNER,
      }).session(session);
      if (!ownerRole) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create owner role");
      }

      const [branch] = await BranchModel.create(
        [
          {
            businessId: business._id,
            name: input.branchName ?? "Main Branch",
            code: input.branchCode ?? "MAIN",
            ...(input.branchAddress ? { address: input.branchAddress } : {}),
          },
        ],
        { session },
      );
      if (!branch) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create initial branch");
      }

      const [membership] = await MembershipModel.create(
        [
          {
            userId,
            businessId: business._id,
            roleIds: [ownerRole._id],
            branchIds: [],
            status: "active",
          },
        ],
        { session },
      );
      if (!membership) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create owner membership");
      }

      await SessionModel.updateOne(
        { _id: sessionId },
        { $set: { activeBusinessId: business._id } },
        { session },
      );

      await AuditLogModel.create(
        [
          {
            actorId: userId,
            businessId: business._id,
            action: "business.onboard",
            entityType: "Business",
            entityId: business._id.toString(),
            summary: `Created business ${business.slug}`,
            requestId,
          },
        ],
        { session },
      );

      return { business, branch, membership };
    });

    return {
      business: toPublicBusiness(result.business),
      branch: toPublicBranch(result.branch),
      membership: toPublicMembership(result.membership, result.business),
    };
  }

  async getCurrent(businessId: string) {
    const business = await BusinessModel.findById(businessId);
    if (!business) {
      throw new AppError(ErrorCode.NOT_FOUND, "Business was not found");
    }
    return toPublicBusiness(business);
  }

  async updateSettings(businessId: string, input: UpdateBusinessSettingsInput) {
    const business = await BusinessModel.findById(businessId);
    if (!business) {
      throw new AppError(ErrorCode.NOT_FOUND, "Business was not found");
    }
    this.assertWritable(business.status);

    const settings = business.settings ?? {
      currency: "PKR",
      timezone: "Asia/Karachi",
      reservationMinutes: 30,
      stockVisibility: "availability" as const,
      allowNegativeStock: false,
      taxRateBps: 0,
      delivery: {
        pickupEnabled: true,
        deliveryEnabled: true,
        feeMinor: 0,
        freeAboveMinor: null,
      },
    };
    if (input.currency) settings.currency = input.currency.toUpperCase();
    if (input.timezone) settings.timezone = input.timezone;
    if (input.reservationMinutes) settings.reservationMinutes = input.reservationMinutes;
    if (input.stockVisibility) settings.stockVisibility = input.stockVisibility;
    if (input.taxRateBps !== undefined) settings.taxRateBps = input.taxRateBps;
    if (input.delivery) {
      settings.delivery = {
        pickupEnabled: input.delivery.pickupEnabled ?? settings.delivery?.pickupEnabled ?? true,
        deliveryEnabled: input.delivery.deliveryEnabled ?? settings.delivery?.deliveryEnabled ?? true,
        feeMinor: input.delivery.feeMinor ?? settings.delivery?.feeMinor ?? 0,
        freeAboveMinor:
          input.delivery.freeAboveMinor !== undefined
            ? input.delivery.freeAboveMinor
            : (settings.delivery?.freeAboveMinor ?? null),
      };
    }
    business.settings = settings;
    business.markModified("settings");
    await business.save();
    return toPublicBusiness(business);
  }

  async switchBusiness(userId: string, sessionId: string, businessId: string) {
    const membership = await MembershipModel.findOne({ userId, businessId, status: "active" });
    if (!membership) {
      throw new AppError(ErrorCode.TENANT_FORBIDDEN, "You do not have access to this business");
    }

    const business = await BusinessModel.findById(businessId);
    if (!business) {
      throw new AppError(ErrorCode.NOT_FOUND, "Business was not found");
    }

    await SessionModel.updateOne({ _id: sessionId }, { $set: { activeBusinessId: business._id } });
    return toPublicBusiness(business);
  }

  async listMemberships(userId: string) {
    const memberships = await MembershipModel.find({ userId, status: "active" });
    const businessIds = memberships.map((membership) => membership.businessId);
    const businesses = await BusinessModel.find({ _id: { $in: businessIds } });
    const byId = new Map(businesses.map((business) => [business._id.toString(), business]));
    return memberships.map((membership) =>
      toPublicMembership(membership, byId.get(membership.businessId.toString()) ?? null),
    );
  }

  async listBranches(businessId: string) {
    const branches = await BranchModel.find({ businessId }).sort({ createdAt: 1 });
    return branches.map(toPublicBranch);
  }

  async createBranch(businessId: string, input: CreateBranchInput) {
    const business = await BusinessModel.findById(businessId);
    if (!business) {
      throw new AppError(ErrorCode.NOT_FOUND, "Business was not found");
    }
    this.assertWritable(business.status);

    try {
      const branch = await BranchModel.create({
        businessId,
        name: input.name,
        code: input.code.toUpperCase(),
        ...(input.address ? { address: input.address } : {}),
      });
      return toPublicBranch(branch);
    } catch (error) {
      if (this.isDuplicate(error)) {
        throw new AppError(ErrorCode.CONFLICT, "A branch with this code already exists");
      }
      throw error;
    }
  }

  async updateBranch(businessId: string, branchId: string, input: UpdateBranchInput) {
    const business = await BusinessModel.findById(businessId);
    if (!business) {
      throw new AppError(ErrorCode.NOT_FOUND, "Business was not found");
    }
    this.assertWritable(business.status);

    const branch = await BranchModel.findOne({ _id: branchId, businessId });
    if (!branch) {
      throw new AppError(ErrorCode.NOT_FOUND, "Branch was not found");
    }

    if (input.name) branch.name = input.name;
    if (input.code) branch.code = input.code.toUpperCase();
    if (input.address !== undefined) branch.address = input.address;
    if (input.status) branch.status = input.status;
    await branch.save();
    return toPublicBranch(branch);
  }

  async listPublicShops(query: { q?: string; page: number; limit: number }) {
    const filter: Record<string, unknown> = { status: "active" };
    const search = query.q?.trim();
    if (search) {
      filter.name = { $regex: escapeRegex(search), $options: "i" };
    }

    const [total, businesses] = await Promise.all([
      BusinessModel.countDocuments(filter),
      BusinessModel.find(filter)
        .sort({ name: 1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
    ]);
    const branches = await BranchModel.find({
      businessId: { $in: businesses.map((business) => business._id) },
      status: "active",
    }).sort({ createdAt: 1 });
    const branchesByBusiness = new Map<string, typeof branches>();
    for (const branch of branches) {
      const key = branch.businessId.toString();
      const current = branchesByBusiness.get(key) ?? [];
      current.push(branch);
      branchesByBusiness.set(key, current);
    }

    return {
      shops: businesses.map((business) => ({
        id: business._id.toString(),
        name: business.name,
        slug: business.slug,
        currency: business.settings?.currency ?? "PKR",
        branches: (branchesByBusiness.get(business._id.toString()) ?? []).map((branch) => ({
          id: branch._id.toString(),
          name: branch.name,
          address: branch.address ?? null,
        })),
      })),
      total,
    };
  }

  async getPublicShop(slug: string) {
    const business = await this.requirePublicBusiness(slug);
    const branches = await BranchModel.find({ businessId: business._id, status: "active" }).sort({ createdAt: 1 });
    return {
      id: business._id.toString(),
      name: business.name,
      slug: business.slug,
      shopPath: `/shop/${business.slug}`,
      currency: business.settings?.currency ?? "PKR",
      stockVisibility: business.settings?.stockVisibility ?? "availability",
      taxRateBps: business.settings?.taxRateBps ?? 0,
      delivery: {
        pickupEnabled: business.settings?.delivery?.pickupEnabled ?? true,
        deliveryEnabled: business.settings?.delivery?.deliveryEnabled ?? true,
        feeMinor: business.settings?.delivery?.feeMinor ?? 0,
        freeAboveMinor: business.settings?.delivery?.freeAboveMinor ?? null,
      },
      branches: branches.map((branch) => ({
        id: branch._id.toString(),
        name: branch.name,
        code: branch.code,
        address: branch.address ?? null,
      })),
    };
  }

  async getPublicBusinessId(slug: string) {
    const business = await this.requirePublicBusiness(slug);
    return business._id.toString();
  }

  private async requirePublicBusiness(slug: string) {
    const business = await BusinessModel.findOne({ slug: slug.toLowerCase() });
    if (!business || business.status === "cancelled") {
      throw new AppError(ErrorCode.NOT_FOUND, "Shop was not found");
    }
    if (business.status === "suspended") {
      throw new AppError(ErrorCode.BUSINESS_SUSPENDED, "This shop is currently unavailable");
    }
    return business;
  }

  async listPlatformBusinesses() {
    const businesses = await BusinessModel.find().sort({ createdAt: -1 });
    return businesses.map(toPublicBusiness);
  }

  async suspendBusiness(actorId: string, businessId: string, requestId: string) {
    const business = await BusinessModel.findById(businessId);
    if (!business) {
      throw new AppError(ErrorCode.NOT_FOUND, "Business was not found");
    }
    business.status = "suspended";
    await business.save();
    await AuditLogModel.create({
      actorId,
      businessId: business._id,
      action: "business.suspend",
      entityType: "Business",
      entityId: business._id.toString(),
      summary: `Suspended business ${business.slug}`,
      requestId,
    });
    return toPublicBusiness(business);
  }

  async resolveTenant(userId: string, sessionId: string) {
    const session = await SessionModel.findById(sessionId);
    const memberships = await MembershipModel.find({ userId, status: "active" });
    if (memberships.length === 0) {
      throw new AppError(ErrorCode.TENANT_FORBIDDEN, "No active business membership was found");
    }

    let membership =
      memberships.find((item) => item.businessId.toString() === session?.activeBusinessId?.toString()) ??
      memberships[0];

    if (!membership) {
      throw new AppError(ErrorCode.TENANT_FORBIDDEN, "No active business membership was found");
    }

    if (session && session.activeBusinessId?.toString() !== membership.businessId.toString()) {
      session.activeBusinessId = membership.businessId;
      await session.save();
    }

    const business = await BusinessModel.findById(membership.businessId);
    if (!business) {
      throw new AppError(ErrorCode.NOT_FOUND, "Business was not found");
    }

    await this.roleService.syncCashierRole(membership.businessId.toString());
    const roles = await RoleModel.find({
      _id: { $in: membership.roleIds },
      businessId: membership.businessId,
    });
    const permissions = [...new Set(roles.flatMap((role) => role.permissionKeys))];

    return {
      businessId: business._id.toString(),
      membershipId: membership._id.toString(),
      permissions,
      allowedBranchIds: membership.branchIds.map((branchId) => branchId.toString()),
      businessStatus: business.status,
    };
  }

  assertWritable(status: string) {
    if (status === "suspended" || status === "cancelled") {
      throw new AppError(ErrorCode.BUSINESS_SUSPENDED, "This business is suspended");
    }
  }

  private async allocateSlug(base: string) {
    const normalized = slugify(base);
    if (normalized.length < 3) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Business slug must be at least 3 characters");
    }

    let candidate = normalized;
    let suffix = 2;
    while (await BusinessModel.exists({ slug: candidate })) {
      candidate = `${normalized.slice(0, 55)}-${suffix}`;
      suffix += 1;
    }
    return candidate;
  }

  private isDuplicate(error: unknown) {
    return Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);
  }
}

export type TenantContext = Awaited<ReturnType<BusinessService["resolveTenant"]>>;

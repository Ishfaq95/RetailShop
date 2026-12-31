import {
  DefaultRoleName,
  ErrorCode,
  type AcceptStaffInviteInput,
  type InviteStaffInput,
  type UpdateStaffInput,
} from "@retail/shared";
import type { Env } from "../../config/env.js";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import { createOpaqueToken, hashPassword, hashToken } from "../auth/auth.crypto.js";
import { UserModel, type UserDocument } from "../auth/user.model.js";
import { AuditLogModel } from "../audit/audit.model.js";
import { BranchModel } from "../business/branch.model.js";
import { BusinessModel } from "../business/business.model.js";
import { MembershipModel } from "../business/membership.model.js";
import { RoleModel } from "../business/role.model.js";
import { RoleService } from "./role.service.js";
import { StaffInviteModel } from "./staffInvite.model.js";

export class StaffService {
  constructor(
    private readonly env: Env,
    private readonly roleService = new RoleService(),
  ) {}

  async list(businessId: string) {
    const memberships = await MembershipModel.find({ businessId }).sort({ createdAt: 1 });
    const users = await UserModel.find({ _id: { $in: memberships.map((item) => item.userId) } });
    const roles = await RoleModel.find({ businessId });
    const userById = new Map(users.map((user) => [user._id.toString(), user]));
    const roleById = new Map(roles.map((role) => [role._id.toString(), role]));

    return memberships.map((membership) => {
      const user = userById.get(membership.userId.toString());
      return {
        id: membership._id.toString(),
        status: membership.status,
        branchIds: membership.branchIds.map((branchId) => branchId.toString()),
        roles: membership.roleIds.map((roleId) => {
          const role = roleById.get(roleId.toString());
          return {
            id: roleId.toString(),
            name: role?.name ?? "Unknown",
          };
        }),
        user: user
          ? {
              id: user._id.toString(),
              name: user.name,
              email: user.email ?? null,
              phone: user.phone ?? null,
            }
          : null,
      };
    });
  }

  async invite(businessId: string, actorId: string, input: InviteStaffInput, requestId: string) {
    const business = await BusinessModel.findById(businessId);
    if (!business) {
      throw new AppError(ErrorCode.NOT_FOUND, "Business was not found");
    }
    if (business.status === "suspended" || business.status === "cancelled") {
      throw new AppError(ErrorCode.BUSINESS_SUSPENDED, "This business is suspended");
    }

    await this.roleService.requireBusinessRoles(businessId, input.roleIds);
    await this.requireBusinessBranches(businessId, input.branchIds ?? []);

    const existingUser = input.email
      ? await UserModel.findOne({ email: input.email })
      : input.phone
        ? await UserModel.findOne({ phone: input.phone })
        : null;

    const result = await withTransaction(async (session) => {
      let user: UserDocument | null = existingUser;
      let createdUser = false;
      if (!user) {
        const [created] = await UserModel.create(
          [
            {
              name: input.name,
              passwordHash: await hashPassword(input.password ?? createOpaqueToken()),
              ...(input.email ? { email: input.email } : {}),
              ...(input.phone ? { phone: input.phone } : {}),
            },
          ],
          { session },
        );
        user = created ?? null;
        createdUser = true;
      } else if (input.password) {
        throw new AppError(ErrorCode.CONFLICT, "This email or phone already has an account. Invite without a password.");
      }
      if (!user) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create staff user");
      }

      const existingMembership = await MembershipModel.findOne({
        userId: user._id,
        businessId,
      }).session(session);
      if (existingMembership) {
        throw new AppError(ErrorCode.CONFLICT, "This user is already a member of the business");
      }

      const [membership] = await MembershipModel.create(
        [
          {
            userId: user._id,
            businessId,
            roleIds: input.roleIds,
            branchIds: input.branchIds ?? [],
            status: input.password && createdUser ? "active" : "invited",
          },
        ],
        { session },
      );
      if (!membership) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create staff membership");
      }

      const token = createOpaqueToken();
      await StaffInviteModel.create(
        [
          {
            businessId,
            membershipId: membership._id,
            userId: user._id,
            tokenHash: hashToken(token),
            expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
            mustSetPassword: createdUser && !input.password,
            ...(input.password && createdUser ? { acceptedAt: new Date() } : {}),
          },
        ],
        { session },
      );

      await AuditLogModel.create(
        [
          {
            actorId,
            businessId,
            action: "staff.invite",
            entityType: "Membership",
            entityId: membership._id.toString(),
            summary: `Invited staff ${user.email ?? user.phone ?? user.name}`,
            requestId,
          },
        ],
        { session },
      );

      return { membership, user, token, createdUser };
    });

    return {
      membershipId: result.membership._id.toString(),
      status: result.membership.status,
      createdUser: result.createdUser,
      inviteToken: this.env.NODE_ENV === "production" ? undefined : result.token,
    };
  }

  async accept(input: AcceptStaffInviteInput) {
    const invite = await StaffInviteModel.findOne({ tokenHash: hashToken(input.token) });
    if (!invite || invite.acceptedAt || invite.expiresAt.getTime() <= Date.now()) {
      throw new AppError(ErrorCode.UNAUTHENTICATED, "Invite token is invalid or expired");
    }

    const user = await UserModel.findById(invite.userId);
    const membership = await MembershipModel.findById(invite.membershipId);
    if (!user || !membership) {
      throw new AppError(ErrorCode.NOT_FOUND, "Invite was not found");
    }

    if (invite.mustSetPassword && !input.password) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Password is required to accept this invite");
    }

    await withTransaction(async (session) => {
      if (input.password) {
        user.passwordHash = await hashPassword(input.password);
        await user.save({ session });
      }
      membership.status = "active";
      await membership.save({ session });
      invite.acceptedAt = new Date();
      await invite.save({ session });
    });

    return { accepted: true, businessId: membership.businessId.toString() };
  }

  async update(businessId: string, membershipId: string, actorId: string, input: UpdateStaffInput, requestId: string) {
    const membership = await MembershipModel.findOne({ _id: membershipId, businessId });
    if (!membership) {
      throw new AppError(ErrorCode.NOT_FOUND, "Staff member was not found");
    }

    if (input.roleIds) {
      await this.roleService.requireBusinessRoles(businessId, input.roleIds);
      membership.roleIds = input.roleIds as unknown as typeof membership.roleIds;
    }
    if (input.branchIds) {
      await this.requireBusinessBranches(businessId, input.branchIds);
      membership.branchIds = input.branchIds as unknown as typeof membership.branchIds;
    }
    if (input.password) {
      if (membership.status !== "invited") {
        throw new AppError(ErrorCode.CONFLICT, "A password can be set only for invited staff");
      }
      const user = await UserModel.findById(membership.userId);
      if (!user) {
        throw new AppError(ErrorCode.NOT_FOUND, "Staff user was not found");
      }
      const invite = await StaffInviteModel.findOne({ membershipId: membership._id }).sort({ createdAt: -1 });
      if (invite?.mustSetPassword) {
        user.passwordHash = await hashPassword(input.password);
        await user.save();
      }
      membership.status = "active";
      await StaffInviteModel.updateMany(
        { membershipId: membership._id, acceptedAt: { $exists: false } },
        { acceptedAt: new Date() },
      );
    }
    if (input.status) {
      if (input.status === "disabled") {
        await this.assertNotLastOwner(businessId, membership._id.toString());
      }
      membership.status = input.status;
    }

    await membership.save();
    await AuditLogModel.create({
      actorId,
      businessId,
      action: "staff.update",
      entityType: "Membership",
      entityId: membership._id.toString(),
      summary: "Updated staff membership",
      requestId,
    });

    return { id: membership._id.toString(), status: membership.status };
  }

  private async requireBusinessBranches(businessId: string, branchIds: string[]) {
    if (branchIds.length === 0) {
      return;
    }
    const branches = await BranchModel.find({ _id: { $in: branchIds }, businessId });
    if (branches.length !== branchIds.length) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "One or more branches do not belong to this business");
    }
  }

  private async assertNotLastOwner(businessId: string, membershipId: string) {
    const ownerRole = await RoleModel.findOne({ businessId, name: DefaultRoleName.OWNER });
    if (!ownerRole) {
      return;
    }
    const owners = await MembershipModel.find({
      businessId,
      status: "active",
      roleIds: ownerRole._id,
    });
    if (owners.length === 1 && owners[0]?._id.toString() === membershipId) {
      throw new AppError(ErrorCode.CONFLICT, "The last owner cannot be disabled");
    }
  }
}

import {
  DefaultRoleName,
  ErrorCode,
  businessPermissions,
  defaultRoleBundles,
  type CreateRoleInput,
  type UpdateRoleInput,
} from "@retail/shared";
import type { ClientSession } from "mongoose";
import { AppError } from "../../http/appError.js";
import { RoleModel } from "../business/role.model.js";

export class RoleService {
  async ensureDefaultRoles(businessId: string, session?: ClientSession) {
    for (const name of Object.values(DefaultRoleName)) {
      const existing = await RoleModel.findOne({ businessId, name }).session(session ?? null);
      if (!existing) {
        await RoleModel.create(
          [
            {
              businessId,
              name,
              permissionKeys: defaultRoleBundles[name],
              isSystem: true,
            },
          ],
          session ? { session } : undefined,
        );
      }
    }
  }

  async list(businessId: string) {
    await this.ensureDefaultRoles(businessId);
    await this.syncCashierRole(businessId);
    const roles = await RoleModel.find({ businessId }).sort({ name: 1 });
    return roles.map((role) => this.toPublic(role));
  }

  async create(businessId: string, input: CreateRoleInput) {
    this.assertBusinessPermissions(input.permissionKeys);
    try {
      const role = await RoleModel.create({
        businessId,
        name: input.name,
        permissionKeys: input.permissionKeys,
        isSystem: false,
      });
      return this.toPublic(role);
    } catch (error) {
      if (this.isDuplicate(error)) {
        throw new AppError(ErrorCode.CONFLICT, "A role with this name already exists");
      }
      throw error;
    }
  }

  async update(businessId: string, roleId: string, input: UpdateRoleInput) {
    const role = await RoleModel.findOne({ _id: roleId, businessId });
    if (!role) {
      throw new AppError(ErrorCode.NOT_FOUND, "Role was not found");
    }
    if (role.isSystem && role.name === DefaultRoleName.OWNER) {
      throw new AppError(ErrorCode.FORBIDDEN, "The Owner role cannot be changed");
    }
    if (input.permissionKeys) {
      this.assertBusinessPermissions(input.permissionKeys);
      role.permissionKeys = input.permissionKeys;
    }
    if (input.name) {
      if (role.isSystem) {
        throw new AppError(ErrorCode.FORBIDDEN, "System role names cannot be changed");
      }
      role.name = input.name;
    }
    await role.save();
    return this.toPublic(role);
  }

  async syncCashierRole(businessId: string) {
    await RoleModel.updateOne(
      { businessId, name: DefaultRoleName.CASHIER, isSystem: true },
      { $set: { permissionKeys: defaultRoleBundles.Cashier } },
    );
  }

  async requireBusinessRoles(businessId: string, roleIds: string[]) {
    const roles = await RoleModel.find({ _id: { $in: roleIds }, businessId });
    if (roles.length !== roleIds.length) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "One or more roles do not belong to this business");
    }
    return roles;
  }

  private assertBusinessPermissions(permissionKeys: string[]) {
    const allowed = new Set<string>(businessPermissions);
    if (permissionKeys.some((permission) => !allowed.has(permission))) {
      throw new AppError(ErrorCode.FORBIDDEN, "Roles cannot include platform permissions");
    }
  }

  private toPublic(role: { _id: { toString(): string }; name: string; permissionKeys: string[]; isSystem: boolean }) {
    return {
      id: role._id.toString(),
      name: role.name,
      permissionKeys: role.permissionKeys,
      isSystem: role.isSystem,
    };
  }

  private isDuplicate(error: unknown) {
    return Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);
  }
}

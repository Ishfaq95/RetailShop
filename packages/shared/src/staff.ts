import { z } from "zod";
import { businessPermissions } from "./permissions.js";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");
const permissionSchema = z.enum(businessPermissions as [string, ...string[]]);

export const createRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(80),
    permissionKeys: z.array(permissionSchema).min(1),
  })
  .strict();

export const updateRoleSchema = z
  .object({
    name: z.string().trim().min(2).max(80).optional(),
    permissionKeys: z.array(permissionSchema).min(1).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

export const inviteStaffSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254).transform((value) => value.toLowerCase()).optional(),
    phone: z
      .string()
      .trim()
      .regex(/^\+?[0-9]{10,15}$/, "Phone must contain 10 to 15 digits")
      .optional(),
    roleIds: z.array(objectIdSchema).min(1),
    branchIds: z.array(objectIdSchema).optional(),
    password: z.string().min(8).max(128).optional(),
  })
  .strict()
  .refine((value) => Boolean(value.email || value.phone), {
    message: "Email or phone is required",
    path: ["email"],
  });

export const acceptStaffInviteSchema = z
  .object({
    token: z.string().min(20),
    password: z.string().min(8).max(128).optional(),
  })
  .strict();

export const updateStaffSchema = z
  .object({
    roleIds: z.array(objectIdSchema).min(1).optional(),
    branchIds: z.array(objectIdSchema).optional(),
    status: z.enum(["active", "disabled"]).optional(),
    password: z.string().min(8).max(128).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

export type CreateRoleInput = z.infer<typeof createRoleSchema>;
export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;
export type InviteStaffInput = z.infer<typeof inviteStaffSchema>;
export type AcceptStaffInviteInput = z.infer<typeof acceptStaffInviteSchema>;
export type UpdateStaffInput = z.infer<typeof updateStaffSchema>;

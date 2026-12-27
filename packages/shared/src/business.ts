import { z } from "zod";

export const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Slug may contain lowercase letters, numbers, and hyphens")
  .min(3)
  .max(60);

export const onboardBusinessSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    slug: slugSchema.optional(),
    branchName: z.string().trim().min(2).max(120).optional(),
    branchCode: z.string().trim().min(1).max(20).optional(),
    branchAddress: z.string().trim().max(300).optional(),
  })
  .strict();

export const switchBusinessSchema = z
  .object({
    businessId: z.string().regex(/^[a-fA-F0-9]{24}$/, "businessId must be a valid id"),
  })
  .strict();

export const updateBusinessSettingsSchema = z
  .object({
    currency: z.string().trim().length(3).optional(),
    timezone: z.string().trim().min(3).max(80).optional(),
    reservationMinutes: z.number().int().min(5).max(1440).optional(),
    stockVisibility: z.enum(["exact", "in_stock_out", "availability"]).optional(),
    taxRateBps: z.number().int().min(0).max(10_000).optional(),
    delivery: z
      .object({
        pickupEnabled: z.boolean().optional(),
        deliveryEnabled: z.boolean().optional(),
        feeMinor: z.number().int().min(0).optional(),
        freeAboveMinor: z.number().int().min(0).nullable().optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one setting is required",
  });

export const createBranchSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    code: z.string().trim().min(1).max(20),
    address: z.string().trim().max(300).optional(),
  })
  .strict();

export const updateBranchSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    code: z.string().trim().min(1).max(20).optional(),
    address: z.string().trim().max(300).optional(),
    status: z.enum(["active", "inactive"]).optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: "At least one field is required",
  });

export type OnboardBusinessInput = z.infer<typeof onboardBusinessSchema>;
export type SwitchBusinessInput = z.infer<typeof switchBusinessSchema>;
export type UpdateBusinessSettingsInput = z.infer<typeof updateBusinessSettingsSchema>;
export type CreateBranchInput = z.infer<typeof createBranchSchema>;
export type UpdateBranchInput = z.infer<typeof updateBranchSchema>;

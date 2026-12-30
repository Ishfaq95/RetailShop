import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");
const moneySchema = z.number().int().nonnegative();
const decimalSchema = z
  .string()
  .trim()
  .regex(/^\d+(\.\d+)?$/, "Quantity must be a positive decimal");

export const createCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    parentId: objectIdSchema.optional(),
    sortOrder: z.number().int().min(0).default(0),
  })
  .strict();

export const updateCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    parentId: objectIdSchema.nullable().optional(),
    sortOrder: z.number().int().min(0).optional(),
    active: z.boolean().optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });

export const createUnitSchema = z
  .object({
    name: z.string().trim().min(1).max(80),
    code: z.string().trim().min(1).max(20),
    dimension: z.enum(["count", "weight", "volume", "length", "other"]),
    precision: z.number().int().min(0).max(6),
  })
  .strict();

export const createConversionSchema = z
  .object({
    fromUnitId: objectIdSchema,
    toUnitId: objectIdSchema,
    factor: decimalSchema.refine((value) => Number(value) > 0, { message: "Factor must be greater than zero" }),
  })
  .strict();

export const variantInputSchema = z
  .object({
    sku: z.string().trim().min(1).max(80),
    barcode: z.string().trim().min(1).max(80).optional(),
    options: z.record(z.string().trim().min(1).max(40), z.string().trim().min(1).max(80)).default({}),
    defaultPriceMinor: moneySchema,
    costMinor: moneySchema.optional(),
    lowStockThreshold: decimalSchema.optional(),
  })
  .strict();

export const createProductSchema = z
  .object({
    name: z.string().trim().min(2).max(160),
    description: z.string().trim().max(2000).optional(),
    categoryId: objectIdSchema.optional(),
    baseUnitId: objectIdSchema,
    saleUnitId: objectIdSchema.optional(),
    purchaseUnitId: objectIdSchema.optional(),
    trackInventory: z.boolean().default(true),
    customerVisible: z.boolean().default(true),
    taxClass: z.string().trim().max(40).optional(),
    variants: z.array(variantInputSchema).min(1),
  })
  .strict();

export const updateProductSchema = z
  .object({
    name: z.string().trim().min(2).max(160).optional(),
    description: z.string().trim().max(2000).optional(),
    categoryId: objectIdSchema.nullable().optional(),
    customerVisible: z.boolean().optional(),
    active: z.boolean().optional(),
    taxClass: z.string().trim().max(40).nullable().optional(),
    imageUrls: z
      .array(
        z
          .string()
          .trim()
          .min(1)
          .max(300)
          .regex(/^\/[A-Za-z0-9/_\-.]+$/, "Image URL must be a local path"),
      )
      .max(8)
      .optional(),
  })
  .strict()
  .refine((value) => Object.keys(value).length > 0, { message: "At least one field is required" });

export const setPriceSchema = z
  .object({
    variantId: objectIdSchema,
    priceMinor: moneySchema,
    branchId: objectIdSchema.optional(),
  })
  .strict();

export type CreateCategoryInput = z.infer<typeof createCategorySchema>;
export type UpdateCategoryInput = z.infer<typeof updateCategorySchema>;
export type CreateUnitInput = z.infer<typeof createUnitSchema>;
export type CreateConversionInput = z.infer<typeof createConversionSchema>;
export type CreateProductInput = z.infer<typeof createProductSchema>;
export type UpdateProductInput = z.infer<typeof updateProductSchema>;
export type SetPriceInput = z.infer<typeof setPriceSchema>;
export type VariantInput = z.infer<typeof variantInputSchema>;

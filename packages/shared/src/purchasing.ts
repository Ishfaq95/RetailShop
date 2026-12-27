import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");
const positiveQuantitySchema = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/, "Quantity must be a decimal with up to 6 places")
  .refine((value) => Number(value) > 0, "Quantity must be greater than zero");
const moneyMinorSchema = z.number().int();
const positiveMoneyMinorSchema = z.number().int().positive();
const idempotencyKeySchema = z.string().trim().min(8).max(80).optional();

export const createSupplierSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(20).optional(),
    email: z.string().trim().email().optional(),
    address: z.string().trim().max(300).optional(),
    notes: z.string().trim().max(500).optional(),
    openingBalanceMinor: moneyMinorSchema.default(0),
  })
  .strict();

export const updateSupplierSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().min(7).max(20).nullable().optional(),
    email: z.string().trim().email().nullable().optional(),
    address: z.string().trim().max(300).nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict();

export const supplierAdjustmentSchema = z
  .object({
    direction: z.enum(["increase", "decrease"]),
    amountMinor: positiveMoneyMinorSchema,
    reason: z.string().trim().min(2).max(300),
  })
  .strict();

const purchaseLineSchema = z
  .object({
    variantId: objectIdSchema,
    quantity: positiveQuantitySchema,
    unitId: objectIdSchema,
    unitCostMinor: z.number().int().nonnegative(),
    discountMinor: z.number().int().nonnegative().default(0),
    taxRateBps: z.number().int().min(0).max(10_000).default(0),
  })
  .strict();

export const createPurchaseSchema = z
  .object({
    supplierId: objectIdSchema,
    branchId: objectIdSchema,
    invoiceNumber: z.string().trim().min(1).max(80).optional(),
    invoiceDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Invoice date must be YYYY-MM-DD")
      .optional(),
    receiveNow: z.boolean().default(false),
    idempotencyKey: idempotencyKeySchema,
    lines: z.array(purchaseLineSchema).min(1).max(100),
  })
  .strict();

export const receivePurchaseSchema = z
  .object({
    idempotencyKey: idempotencyKeySchema,
    lines: z
      .array(
        z
          .object({
            variantId: objectIdSchema,
            quantity: positiveQuantitySchema,
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

export const supplierPaymentSchema = z
  .object({
    supplierId: objectIdSchema,
    amountMinor: positiveMoneyMinorSchema,
    method: z.enum(["cash", "bank", "other"]),
    purchaseId: objectIdSchema.optional(),
    note: z.string().trim().max(300).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const supplierReturnSchema = z
  .object({
    supplierId: objectIdSchema,
    branchId: objectIdSchema,
    purchaseId: objectIdSchema.optional(),
    reason: z.string().trim().min(2).max(300),
    idempotencyKey: idempotencyKeySchema,
    lines: z
      .array(
        z
          .object({
            variantId: objectIdSchema,
            quantity: positiveQuantitySchema,
            unitId: objectIdSchema,
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

export type CreateSupplierInput = z.infer<typeof createSupplierSchema>;
export type UpdateSupplierInput = z.infer<typeof updateSupplierSchema>;
export type SupplierAdjustmentInput = z.infer<typeof supplierAdjustmentSchema>;
export type CreatePurchaseInput = z.infer<typeof createPurchaseSchema>;
export type ReceivePurchaseInput = z.infer<typeof receivePurchaseSchema>;
export type SupplierPaymentInput = z.infer<typeof supplierPaymentSchema>;
export type SupplierReturnInput = z.infer<typeof supplierReturnSchema>;

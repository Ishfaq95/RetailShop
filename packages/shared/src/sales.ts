import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");
const positiveQuantitySchema = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/, "Quantity must be a decimal with up to 6 places")
  .refine((value) => Number(value) > 0, "Quantity must be greater than zero");
const positiveMoneyMinorSchema = z.number().int().positive();
const idempotencyKeySchema = z.string().trim().min(8).max(80).optional();
const salePaymentMethodSchema = z.enum(["cash", "bank", "card", "wallet", "other"]);
const refundMethodSchema = z.enum(["cash", "bank", "card", "wallet", "other"]);

const saleLineSchema = z
  .object({
    variantId: objectIdSchema,
    quantity: positiveQuantitySchema,
    unitId: objectIdSchema.optional(),
    discountMinor: z.number().int().nonnegative().default(0),
  })
  .strict();

const salePaymentSchema = z
  .object({
    method: salePaymentMethodSchema,
    amountMinor: positiveMoneyMinorSchema,
  })
  .strict();

export const createPosSaleSchema = z
  .object({
    branchId: objectIdSchema,
    customerId: objectIdSchema.nullable().optional(),
    lines: z.array(saleLineSchema).min(1).max(100),
    payments: z.array(salePaymentSchema).max(10).default([]),
    note: z.string().trim().max(300).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const createSaleReturnSchema = z
  .object({
    reason: z.string().trim().min(2).max(300),
    idempotencyKey: idempotencyKeySchema,
    lines: z
      .array(
        z
          .object({
            saleLineId: objectIdSchema,
            quantity: positiveQuantitySchema,
            disposition: z.enum(["restock", "damage"]),
          })
          .strict(),
      )
      .min(1)
      .max(100),
    refunds: z
      .array(
        z
          .object({
            method: refundMethodSchema,
            amountMinor: positiveMoneyMinorSchema,
          })
          .strict(),
      )
      .max(10)
      .default([]),
  })
  .strict();

export const cancelSaleSchema = z
  .object({
    reason: z.string().trim().min(2).max(300),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export type CreatePosSaleInput = z.infer<typeof createPosSaleSchema>;
export type CreateSaleReturnInput = z.infer<typeof createSaleReturnSchema>;
export type CancelSaleInput = z.infer<typeof cancelSaleSchema>;

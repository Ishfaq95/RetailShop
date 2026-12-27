import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");
const positiveMoneyMinorSchema = z.number().int().positive();
const idempotencyKeySchema = z.string().trim().min(8).max(80).optional();
const paymentMethodSchema = z.enum(["cash", "bank", "other"]);

export const createCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().min(7).max(20).optional(),
    email: z.string().trim().email().optional(),
    userId: objectIdSchema.optional(),
    notes: z.string().trim().max(500).optional(),
    openingReceivableMinor: z.number().int().nonnegative().default(0),
  })
  .strict();

export const updateCustomerSchema = z
  .object({
    name: z.string().trim().min(2).max(120).optional(),
    phone: z.string().trim().min(7).max(20).nullable().optional(),
    email: z.string().trim().email().nullable().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    active: z.boolean().optional(),
  })
  .strict();

export const customerChargeSchema = z
  .object({
    amountMinor: positiveMoneyMinorSchema,
    reason: z.string().trim().min(2).max(300),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const customerPaymentSchema = z
  .object({
    amountMinor: positiveMoneyMinorSchema,
    method: paymentMethodSchema,
    note: z.string().trim().max(300).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const customerAdjustmentSchema = z
  .object({
    direction: z.enum(["increase", "decrease"]),
    amountMinor: positiveMoneyMinorSchema,
    reason: z.string().trim().min(2).max(300),
  })
  .strict();

export const walletTopupSchema = z
  .object({
    customerId: objectIdSchema,
    amountMinor: positiveMoneyMinorSchema,
    method: paymentMethodSchema,
    note: z.string().trim().max(300).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const walletAdjustmentSchema = z
  .object({
    customerId: objectIdSchema,
    direction: z.enum(["increase", "decrease"]),
    amountMinor: positiveMoneyMinorSchema,
    reason: z.string().trim().min(2).max(300),
  })
  .strict();

export const walletSpendSchema = z
  .object({
    customerId: objectIdSchema,
    amountMinor: positiveMoneyMinorSchema,
    note: z.string().trim().max(300).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export type CreateCustomerInput = z.infer<typeof createCustomerSchema>;
export type UpdateCustomerInput = z.infer<typeof updateCustomerSchema>;
export type CustomerChargeInput = z.infer<typeof customerChargeSchema>;
export type CustomerPaymentInput = z.infer<typeof customerPaymentSchema>;
export type CustomerAdjustmentInput = z.infer<typeof customerAdjustmentSchema>;
export type WalletTopupInput = z.infer<typeof walletTopupSchema>;
export type WalletAdjustmentInput = z.infer<typeof walletAdjustmentSchema>;
export type WalletSpendInput = z.infer<typeof walletSpendSchema>;

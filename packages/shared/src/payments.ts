import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");
const positiveMoneyMinorSchema = z.number().int().positive();
const idempotencyKeySchema = z.string().trim().min(8).max(80).optional();
const paymentMethodSchema = z.enum(["cash", "bank", "card", "wallet", "other"]);

export const recordPaymentSchema = z
  .object({
    customerId: objectIdSchema,
    orderId: objectIdSchema.optional(),
    saleId: objectIdSchema.optional(),
    method: paymentMethodSchema,
    amountMinor: positiveMoneyMinorSchema,
    reference: z.string().trim().max(80).optional(),
    note: z.string().trim().max(300).optional(),
    pending: z.boolean().optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict()
  .superRefine((value, context) => {
    if (!value.orderId && !value.saleId) {
      context.addIssue({
        code: "custom",
        path: ["orderId"],
        message: "A payment must link to an order or a sale",
      });
    }
    if (value.orderId && value.saleId) {
      context.addIssue({
        code: "custom",
        path: ["saleId"],
        message: "Link a payment to either an order or a sale, not both",
      });
    }
  });

export const createPaymentIntentSchema = z
  .object({
    customerId: objectIdSchema,
    orderId: objectIdSchema.optional(),
    saleId: objectIdSchema.optional(),
    amountMinor: positiveMoneyMinorSchema,
    idempotencyKey: idempotencyKeySchema,
  })
  .strict()
  .superRefine((value, context) => {
    if (!value.orderId && !value.saleId) {
      context.addIssue({
        code: "custom",
        path: ["orderId"],
        message: "A payment intent must link to an order or a sale",
      });
    }
  });

export const confirmPaymentSchema = z
  .object({
    reference: z.string().trim().max(80).optional(),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export const createRefundSchema = z
  .object({
    paymentId: objectIdSchema,
    amountMinor: positiveMoneyMinorSchema,
    method: paymentMethodSchema,
    reason: z.string().trim().min(2).max(300),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const sandboxWebhookSchema = z
  .object({
    eventId: z.string().trim().min(4).max(80),
    paymentId: objectIdSchema,
    status: z.enum(["paid", "failed"]),
    amountMinor: positiveMoneyMinorSchema,
  })
  .strict();

export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
export type CreatePaymentIntentInput = z.infer<typeof createPaymentIntentSchema>;
export type ConfirmPaymentInput = z.infer<typeof confirmPaymentSchema>;
export type CreateRefundInput = z.infer<typeof createRefundSchema>;
export type SandboxWebhookInput = z.infer<typeof sandboxWebhookSchema>;

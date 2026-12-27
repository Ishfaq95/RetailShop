import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");
const positiveQuantitySchema = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/, "Quantity must be a decimal with up to 6 places")
  .refine((value) => Number(value) > 0, "Quantity must be greater than zero");
const idempotencyKeySchema = z.string().trim().min(8).max(80).optional();

const cartLineSchema = z
  .object({
    variantId: objectIdSchema,
    quantity: positiveQuantitySchema,
    unitId: objectIdSchema.optional(),
  })
  .strict();

export const upsertCartSchema = z
  .object({
    branchId: objectIdSchema.optional(),
    lines: z.array(cartLineSchema).max(100),
  })
  .strict();

export const submitCustomerOrderSchema = z
  .object({
    slug: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .min(3)
      .max(60),
    branchId: objectIdSchema,
    fulfilmentType: z.enum(["pickup", "delivery"]),
    paymentIntent: z.enum(["cod", "pay_at_shop", "jazzcash", "easypaisa"]),
    deliveryAddress: z.string().trim().min(5).max(300).optional(),
    deliveryContactName: z.string().trim().min(2).max(120).optional(),
    deliveryContactPhone: z.string().trim().min(5).max(30).optional(),
    note: z.string().trim().max(300).optional(),
    idempotencyKey: idempotencyKeySchema,
    lines: z.array(cartLineSchema).min(1).max(100).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.fulfilmentType === "delivery" && !value.deliveryAddress) {
      context.addIssue({
        code: "custom",
        path: ["deliveryAddress"],
        message: "A delivery address is required",
      });
    }
  });

const reasonSchema = z.string().trim().min(2).max(300);

export const confirmOrderSchema = z
  .object({
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export const rejectOrderSchema = z
  .object({
    reason: reasonSchema,
  })
  .strict();

export const updateOrderStatusSchema = z
  .object({
    status: z.enum(["processing", "ready", "out_for_delivery"]),
    reason: z.string().trim().max(300).optional(),
  })
  .strict();

export const fulfilOrderSchema = z
  .object({
    lines: z
      .array(
        z
          .object({
            lineId: objectIdSchema,
            quantity: positiveQuantitySchema,
          })
          .strict(),
      )
      .min(1)
      .max(100),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const cancelOrderSchema = z
  .object({
    reason: reasonSchema,
  })
  .strict();

export type UpsertCartInput = z.infer<typeof upsertCartSchema>;
export type SubmitCustomerOrderInput = z.infer<typeof submitCustomerOrderSchema>;
export type ConfirmOrderInput = z.infer<typeof confirmOrderSchema>;
export type RejectOrderInput = z.infer<typeof rejectOrderSchema>;
export type UpdateOrderStatusInput = z.infer<typeof updateOrderStatusSchema>;
export type FulfilOrderInput = z.infer<typeof fulfilOrderSchema>;
export type CancelOrderInput = z.infer<typeof cancelOrderSchema>;

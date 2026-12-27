import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");
const positiveQuantitySchema = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/, "Quantity must be a decimal with up to 6 places")
  .refine((value) => Number(value) > 0, "Quantity must be greater than zero");
const reasonSchema = z.string().trim().min(2).max(300);
const idempotencyKeySchema = z.string().trim().min(8).max(80).optional();

export const createDeliverySchema = z
  .object({
    orderId: objectIdSchema,
  })
  .strict();

export const assignDeliverySchema = z
  .object({
    membershipId: objectIdSchema.optional(),
    courierName: z.string().trim().min(2).max(120).optional(),
    courierPhone: z.string().trim().min(5).max(30).optional(),
    courierReference: z.string().trim().max(80).optional(),
    reason: z.string().trim().max(300).optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (!value.membershipId && !value.courierName) {
      context.addIssue({
        code: "custom",
        path: ["membershipId"],
        message: "Assign a staff member or a manual courier",
      });
    }
    if (value.membershipId && value.courierName) {
      context.addIssue({
        code: "custom",
        path: ["courierName"],
        message: "Assign either staff or a courier, not both",
      });
    }
  });

export const completeDeliverySchema = z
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
      .max(100)
      .optional(),
    proofNote: z.string().trim().max(300).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const failDeliverySchema = z
  .object({
    reason: reasonSchema,
  })
  .strict();

export const returnDeliverySchema = z
  .object({
    reason: reasonSchema,
  })
  .strict();

export type CreateDeliveryInput = z.infer<typeof createDeliverySchema>;
export type AssignDeliveryInput = z.infer<typeof assignDeliverySchema>;
export type CompleteDeliveryInput = z.infer<typeof completeDeliverySchema>;
export type FailDeliveryInput = z.infer<typeof failDeliverySchema>;
export type ReturnDeliveryInput = z.infer<typeof returnDeliverySchema>;

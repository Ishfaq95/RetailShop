import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");
const positiveQuantitySchema = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/, "Quantity must be a decimal with up to 6 places")
  .refine((value) => Number(value) > 0, "Quantity must be greater than zero");
const countedQuantitySchema = z
  .string()
  .trim()
  .regex(/^(?:0|[1-9]\d*)(?:\.\d{1,6})?$/, "Quantity must be a decimal with up to 6 places");

export const adjustStockSchema = z
  .object({
    branchId: objectIdSchema,
    variantId: objectIdSchema,
    quantity: positiveQuantitySchema,
    direction: z.enum(["increase", "decrease"]),
    type: z.enum(["opening", "adjustment", "damage", "loss"]).default("adjustment"),
    reason: z.string().trim().min(2).max(300).optional(),
    unitCostMinor: z.number().int().nonnegative().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.direction === "decrease" && !value.reason) {
      context.addIssue({ code: "custom", path: ["reason"], message: "A decrease requires a reason" });
    }
    if (value.type === "opening" && value.direction !== "increase") {
      context.addIssue({ code: "custom", path: ["type"], message: "Opening stock must increase quantity" });
    }
    if ((value.type === "damage" || value.type === "loss") && value.direction !== "decrease") {
      context.addIssue({ code: "custom", path: ["type"], message: "Damage and loss must decrease quantity" });
    }
  });

export const stockCountSchema = z
  .object({
    branchId: objectIdSchema,
    lines: z
      .array(
        z
          .object({
            variantId: objectIdSchema,
            countedQuantity: countedQuantitySchema,
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();

export const stockTransferSchema = z
  .object({
    fromBranchId: objectIdSchema,
    toBranchId: objectIdSchema,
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
  .strict()
  .refine((value) => value.fromBranchId !== value.toBranchId, {
    message: "Choose two different branches",
    path: ["toBranchId"],
  });

export const createReservationSchema = z
  .object({
    branchId: objectIdSchema,
    variantId: objectIdSchema,
    quantity: positiveQuantitySchema,
    idempotencyKey: z.string().trim().min(8).max(80).optional(),
  })
  .strict();

export const consumeReservationSchema = z
  .object({
    quantity: positiveQuantitySchema.optional(),
  })
  .strict();

export type AdjustStockInput = z.infer<typeof adjustStockSchema>;
export type StockCountInput = z.infer<typeof stockCountSchema>;
export type StockTransferInput = z.infer<typeof stockTransferSchema>;
export type CreateReservationInput = z.infer<typeof createReservationSchema>;
export type ConsumeReservationInput = z.infer<typeof consumeReservationSchema>;

import { z } from "zod";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/, "Must be a valid id");
const positiveMoneyMinorSchema = z.number().int().positive();
const idempotencyKeySchema = z.string().trim().min(8).max(80).optional();
const paymentAccountSchema = z.enum(["cash", "bank"]);

export const createExpenseCategorySchema = z
  .object({
    name: z.string().trim().min(2).max(80),
  })
  .strict();

export const createExpenseSchema = z
  .object({
    categoryId: objectIdSchema,
    branchId: objectIdSchema,
    amountMinor: positiveMoneyMinorSchema,
    paymentAccount: paymentAccountSchema,
    incurredOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD"),
    note: z.string().trim().max(300).optional(),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const openCashSessionSchema = z
  .object({
    branchId: objectIdSchema,
    openingFloatMinor: z.number().int().nonnegative(),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export const cashMovementSchema = z
  .object({
    direction: z.enum(["in", "out"]),
    amountMinor: positiveMoneyMinorSchema,
    reason: z.string().trim().min(2).max(300),
  })
  .strict();

export const closeCashSessionSchema = z
  .object({
    countedCashMinor: z.number().int().nonnegative(),
    note: z.string().trim().max(300).optional(),
  })
  .strict();

export const createJournalSchema = z
  .object({
    memo: z.string().trim().min(2).max(300),
    lines: z
      .array(
        z
          .object({
            accountCode: z.string().trim().min(3).max(10),
            debitMinor: z.number().int().nonnegative().default(0),
            creditMinor: z.number().int().nonnegative().default(0),
          })
          .strict(),
      )
      .min(2)
      .max(40),
    idempotencyKey: idempotencyKeySchema,
  })
  .strict();

export const reverseJournalSchema = z
  .object({
    reason: z.string().trim().min(2).max(300),
  })
  .strict();

export type CreateExpenseCategoryInput = z.infer<typeof createExpenseCategorySchema>;
export type CreateExpenseInput = z.infer<typeof createExpenseSchema>;
export type OpenCashSessionInput = z.infer<typeof openCashSessionSchema>;
export type CashMovementInput = z.infer<typeof cashMovementSchema>;
export type CloseCashSessionInput = z.infer<typeof closeCashSessionSchema>;
export type CreateJournalInput = z.infer<typeof createJournalSchema>;
export type ReverseJournalInput = z.infer<typeof reverseJournalSchema>;

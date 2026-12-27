import { Router } from "express";
import multer from "multer";
import {
  ErrorCode,
  Permission,
  cashMovementSchema,
  closeCashSessionSchema,
  createExpenseCategorySchema,
  createExpenseSchema,
  createJournalSchema,
  openCashSessionSchema,
  reverseJournalSchema,
} from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { sendData } from "../../http/response.js";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission, requireTenant, requireWritableBusiness } from "../../middleware/tenant.js";
import { validateBody } from "../../middleware/validate.js";
import type { AuthService } from "../auth/auth.service.js";
import type { BusinessService } from "../business/business.service.js";
import type { AccountingService } from "./accounting.service.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

export function createAccountingRouter(
  authService: AuthService,
  businessService: BusinessService,
  accountingService: AccountingService,
) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);

  router.get(
    "/accounts",
    auth,
    tenant,
    requirePermission(Permission.ACCOUNTING_READ),
    asyncHandler(async (req, res) => {
      sendData(res, await accountingService.listAccounts(req.tenant!.businessId));
    }),
  );

  router.get(
    "/journals",
    auth,
    tenant,
    requirePermission(Permission.ACCOUNTING_READ),
    asyncHandler(async (req, res) => {
      sendData(res, await accountingService.listJournals(req.tenant!.businessId));
    }),
  );

  router.post(
    "/journals",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.ACCOUNTING_POST),
    validateBody(createJournalSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await accountingService.createManualJournal(req.tenant!.businessId, req.auth!.userId, req.body), {}, 201);
    }),
  );

  router.get(
    "/journals/:id",
    auth,
    tenant,
    requirePermission(Permission.ACCOUNTING_READ),
    asyncHandler(async (req, res) => {
      const journalId = req.params.id;
      if (!journalId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Journal id is required");
      sendData(res, await accountingService.getJournal(req.tenant!.businessId, journalId));
    }),
  );

  router.post(
    "/journals/:id/reverse",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.ACCOUNTING_POST),
    validateBody(reverseJournalSchema),
    asyncHandler(async (req, res) => {
      const journalId = req.params.id;
      if (!journalId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Journal id is required");
      sendData(res, await accountingService.reverseJournal(req.tenant!.businessId, req.auth!.userId, journalId, req.body));
    }),
  );

  router.get(
    "/expense-categories",
    auth,
    tenant,
    requirePermission(Permission.EXPENSES_MANAGE),
    asyncHandler(async (req, res) => {
      sendData(res, await accountingService.listExpenseCategories(req.tenant!.businessId));
    }),
  );

  router.post(
    "/expense-categories",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.EXPENSES_MANAGE),
    validateBody(createExpenseCategorySchema),
    asyncHandler(async (req, res) => {
      sendData(res, await accountingService.createExpenseCategory(req.tenant!.businessId, req.body), {}, 201);
    }),
  );

  router.get(
    "/expenses",
    auth,
    tenant,
    requirePermission(Permission.EXPENSES_MANAGE),
    asyncHandler(async (req, res) => {
      sendData(res, await accountingService.listExpenses(req.tenant!.businessId, req.tenant!.allowedBranchIds));
    }),
  );

  router.post(
    "/expenses",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.EXPENSES_MANAGE),
    validateBody(createExpenseSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await accountingService.createExpense(req.tenant!.businessId, req.auth!.userId, req.tenant!.allowedBranchIds, req.body),
        {},
        201,
      );
    }),
  );

  router.post(
    "/expenses/:id/attachments",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.EXPENSES_MANAGE),
    upload.single("file"),
    asyncHandler(async (req, res) => {
      const expenseId = req.params.id;
      if (!expenseId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Expense id is required");
      if (!req.file) throw new AppError(ErrorCode.VALIDATION_ERROR, "A file is required");
      sendData(
        res,
        await accountingService.addExpenseAttachment(req.tenant!.businessId, req.auth!.userId, expenseId, {
          buffer: req.file.buffer,
          mimetype: req.file.mimetype,
          size: req.file.size,
        }),
        {},
        201,
      );
    }),
  );

  router.get(
    "/cash-sessions",
    auth,
    tenant,
    requirePermission(Permission.CASH_SESSION_MANAGE),
    asyncHandler(async (req, res) => {
      sendData(res, await accountingService.listCashSessions(req.tenant!.businessId, req.tenant!.allowedBranchIds));
    }),
  );

  router.post(
    "/cash-sessions/open",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CASH_SESSION_MANAGE),
    validateBody(openCashSessionSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await accountingService.openCashSession(req.tenant!.businessId, req.auth!.userId, req.tenant!.allowedBranchIds, req.body),
        {},
        201,
      );
    }),
  );

  router.post(
    "/cash-sessions/:id/movements",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CASH_SESSION_MANAGE),
    validateBody(cashMovementSchema),
    asyncHandler(async (req, res) => {
      const sessionId = req.params.id;
      if (!sessionId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Cash session id is required");
      sendData(
        res,
        await accountingService.addCashMovement(
          req.tenant!.businessId,
          req.auth!.userId,
          req.tenant!.allowedBranchIds,
          sessionId,
          req.body,
        ),
        {},
        201,
      );
    }),
  );

  router.post(
    "/cash-sessions/:id/close",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CASH_SESSION_MANAGE),
    validateBody(closeCashSessionSchema),
    asyncHandler(async (req, res) => {
      const sessionId = req.params.id;
      if (!sessionId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Cash session id is required");
      sendData(
        res,
        await accountingService.closeCashSession(
          req.tenant!.businessId,
          req.auth!.userId,
          req.tenant!.allowedBranchIds,
          sessionId,
          req.body,
        ),
      );
    }),
  );

  return router;
}

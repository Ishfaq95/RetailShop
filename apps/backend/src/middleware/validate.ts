import type { NextFunction, Request, Response } from "express";
import type { ZodTypeAny } from "zod";
import { ErrorCode } from "@retail/shared";
import { AppError } from "../http/appError.js";

export function validateBody(schema: ZodTypeAny) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      throw new AppError(
        ErrorCode.VALIDATION_ERROR,
        "Request validation failed",
        parsed.error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      );
    }

    req.body = parsed.data;
    next();
  };
}

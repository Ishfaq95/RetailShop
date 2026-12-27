import type { NextFunction, Request, Response } from "express";
import { ErrorCode } from "@retail/shared";
import { AppError } from "../http/appError.js";
import type { Logger } from "../config/logger.js";

export function notFoundHandler(req: Request, _res: Response, next: NextFunction) {
  next(new AppError(ErrorCode.NOT_FOUND, `Route ${req.method} ${req.path} was not found`));
}

export function errorHandler(logger: Logger) {
  return (err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const requestId = req.requestId ?? "unknown";

    if (err && typeof err === "object" && "name" in err && err.name === "MulterError") {
      res.status(400).json({
        error: {
          code: ErrorCode.VALIDATION_ERROR,
          message: "Image upload failed",
          details: [],
          requestId,
        },
      });
      return;
    }

    if (err instanceof AppError) {
      if (err.status >= 500) {
        logger.error({ err, requestId }, err.message);
      }
      res.status(err.status).json({
        error: {
          code: err.code,
          message: err.message,
          details: err.details,
          requestId,
        },
      });
      return;
    }

    logger.error({ err, requestId }, "Unhandled error");
    res.status(500).json({
      error: {
        code: ErrorCode.INTERNAL_ERROR,
        message: "An unexpected error occurred",
        details: [],
        requestId,
      },
    });
  };
}

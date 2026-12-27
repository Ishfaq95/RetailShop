import { ErrorCode, errorStatus, type ApiErrorDetail } from "@retail/shared";

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: ApiErrorDetail[];

  constructor(code: ErrorCode, message: string, details: ApiErrorDetail[] = []) {
    super(message);
    this.code = code;
    this.status = errorStatus[code];
    this.details = details;
  }
}

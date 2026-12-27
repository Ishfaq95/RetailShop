import type { ErrorCode } from "./errors.js";

export type ApiMeta = {
  requestId: string;
  page?: number;
  limit?: number;
  total?: number;
  sort?: string;
};

export type ApiSuccess<T> = {
  data: T;
  meta: ApiMeta;
};

export type ApiErrorDetail = {
  path?: string;
  message: string;
};

export type ApiErrorBody = {
  error: {
    code: ErrorCode;
    message: string;
    details: ApiErrorDetail[];
    requestId: string;
  };
};

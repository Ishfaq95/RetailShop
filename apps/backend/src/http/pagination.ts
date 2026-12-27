import { ErrorCode } from "@retail/shared";
import { AppError } from "./appError.js";

export function readPage(value: unknown) {
  const page = typeof value === "string" ? Number(value) : 1;
  if (!Number.isInteger(page) || page < 1) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "page must be a positive integer");
  }
  return page;
}

export function readLimit(value: unknown) {
  const limit = typeof value === "string" ? Number(value) : 20;
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new AppError(ErrorCode.VALIDATION_ERROR, "limit must be an integer from 1 to 100");
  }
  return limit;
}

export function pageSkip(page: number, limit: number) {
  return (page - 1) * limit;
}

export function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function readSearch(value: unknown) {
  if (typeof value !== "string") return undefined;
  const search = value.trim();
  return search.length > 0 ? search : undefined;
}

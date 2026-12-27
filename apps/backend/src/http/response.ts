import type { Response } from "express";
import type { ApiMeta } from "@retail/shared";

export function sendData<T>(res: Response, data: T, meta: Partial<ApiMeta> = {}, status = 200) {
  res.status(status).json({
    data,
    meta: {
      requestId: res.req.requestId,
      ...meta,
    },
  });
}

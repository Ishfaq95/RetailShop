import pino from "pino";
import type { Env } from "./env.js";

export function createLogger(env: Env) {
  return pino({
    level: env.NODE_ENV === "test" ? "silent" : env.LOG_LEVEL,
    redact: {
      paths: [
        "req.headers.authorization",
        "req.body.password",
        "req.body.refreshToken",
        "req.body.accessToken",
        "req.body.token",
        "password",
        "refreshToken",
        "accessToken",
        "token",
        "passwordHash",
      ],
      remove: true,
    },
  });
}

export type Logger = ReturnType<typeof createLogger>;

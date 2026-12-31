import { config as loadEnv } from "dotenv";
import { z } from "zod";

loadEnv();

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().positive().default(4000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  MONGO_URI: z.string().min(1),
  JWT_ACCESS_SECRET: z.string().min(32),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_SECONDS: z.coerce.number().int().positive().default(604800),
  PASSWORD_RESET_TTL_SECONDS: z.coerce.number().int().positive().default(3600),
  CORS_ORIGIN: z.string().default("http://localhost:5173,http://localhost:5174"),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(900000),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
  PUBLIC_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  PUBLIC_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  WEBHOOK_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
  WEBHOOK_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  PLATFORM_ADMIN_EMAIL: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().email().optional(),
  ),
  PLATFORM_ADMIN_PASSWORD: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(8).optional(),
  ),
  PLATFORM_ADMIN_NAME: z.string().min(2).default("Platform Admin"),
  STORAGE_DIR: z.string().min(1).default("uploads"),
  PAYMENT_WEBHOOK_SECRET: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().min(16).optional(),
  ),
  TRUST_PROXY: z
    .preprocess((value) => value === true || value === "true" || value === "1", z.boolean())
    .default(false),
  SWAGGER_ENABLED: z
    .preprocess((value) => {
      if (value === undefined || value === "") return undefined;
      return value === true || value === "true" || value === "1";
    }, z.boolean().optional()),
  PUBLIC_API_ORIGIN: z.string().url().default("http://localhost:4000"),
  PUBLIC_WEB_ORIGIN: z.string().url().default("http://localhost:5173"),
  GMAIL_USER: z.preprocess((value) => (value === "" ? undefined : value), z.string().email().optional()),
  GMAIL_APP_PASSWORD: z.preprocess((value) => (value === "" ? undefined : value), z.string().min(8).optional()),
  JAZZCASH_MERCHANT_ID: z.preprocess((value) => (value === "" ? undefined : value), z.string().min(1).optional()),
  JAZZCASH_PASSWORD: z.preprocess((value) => (value === "" ? undefined : value), z.string().min(1).optional()),
  JAZZCASH_INTEGRITY_SALT: z.preprocess((value) => (value === "" ? undefined : value), z.string().min(1).optional()),
  JAZZCASH_SANDBOX: z
    .preprocess((value) => value === undefined || value === "" || value === true || value === "true" || value === "1", z.boolean())
    .default(true),
  EASYPAISA_STORE_ID: z.preprocess((value) => (value === "" ? undefined : value), z.string().min(1).optional()),
  EASYPAISA_HASH_KEY: z.preprocess((value) => (value === "" ? undefined : value), z.string().min(16).optional()),
  EASYPAISA_SANDBOX: z
    .preprocess((value) => value === undefined || value === "" || value === true || value === "true" || value === "1", z.boolean())
    .default(true),
});

export type Env = z.infer<typeof envSchema>;

export function loadConfig(
  overrides: Partial<Record<keyof Env, string | number | boolean | undefined>> = {},
): Env {
  const parsed = envSchema.safeParse({
    ...process.env,
    ...overrides,
  });

  if (!parsed.success) {
    const details = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const env = parsed.data;
  if (env.NODE_ENV === "production") {
    const blockedSecrets = new Set([
      "replace-with-a-long-random-access-secret",
      "replace-with-a-long-sandbox-webhook-secret",
    ]);
    if (blockedSecrets.has(env.JWT_ACCESS_SECRET)) {
      throw new Error("JWT_ACCESS_SECRET must be replaced before production start");
    }
    if (!env.PAYMENT_WEBHOOK_SECRET || blockedSecrets.has(env.PAYMENT_WEBHOOK_SECRET)) {
      throw new Error("PAYMENT_WEBHOOK_SECRET must be set to a real value before production start");
    }
  }

  return env;
}

export function isSwaggerEnabled(env: Env) {
  return env.SWAGGER_ENABLED ?? env.NODE_ENV !== "production";
}

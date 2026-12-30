import { randomUUID } from "node:crypto";
import { withLambda, type HandlerResponse } from "@netlify/aws-lambda-compat";
import { ErrorCode } from "@retail/shared";
import serverless from "serverless-http";
import { createApp, type AppLocals } from "./app.js";
import { loadConfig, type Env } from "./config/env.js";
import { createLogger, type Logger } from "./config/logger.js";
import { connectDatabaseCached } from "./db/connect.js";
import { MongoRateLimitStore } from "./middleware/mongoRateLimitStore.js";
import { NetlifyBlobStorage } from "./modules/storage/netlifyBlobStorage.js";
import type { ObjectStorage } from "./modules/storage/objectStorage.js";

type FunctionContext = Parameters<ReturnType<typeof withLambda>>[1];
type Runtime = { env: Env; logger: Logger; app: ReturnType<typeof createApp>; locals: AppLocals };

const EXPIRY_INTERVAL_MS = 60_000;
const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export function loadServerlessConfig(siteUrl?: string): Env {
  const origin = process.env.URL || siteUrl;
  if (!origin && (!process.env.CORS_ORIGIN || !process.env.PUBLIC_API_ORIGIN)) {
    throw new Error("Site URL is not available");
  }
  return loadConfig({
    // Deployed sites are public, so development-only behaviour must never be enabled.
    NODE_ENV: "production",
    // The client IP comes from Netlify's context, so forwarded headers are ignored.
    TRUST_PROXY: "false",
    CORS_ORIGIN: process.env.CORS_ORIGIN || origin,
    PUBLIC_API_ORIGIN: process.env.PUBLIC_API_ORIGIN || origin,
  });
}

async function expire(locals: AppLocals) {
  const reservations = await locals.inventoryService.expireDueReservations();
  const orders = await locals.orderService.expirePendingOrders();
  return { reservations: reservations.expired, orders: orders.expired };
}

export function createServerlessHandlers(
  overrides: { env?: Env; storage?: ObjectStorage; expiryIntervalMs?: number } = {},
) {
  let runtime: Runtime | null = null;
  let lastExpiry = 0;

  async function start(siteUrl?: string) {
    if (!runtime) {
      const env = overrides.env ?? loadServerlessConfig(siteUrl);
      const logger = createLogger(env);
      const app = createApp(env, logger, {
        storage: overrides.storage ?? new NetlifyBlobStorage(),
        authRateLimitStore: new MongoRateLimitStore("auth"),
      });
      runtime = { env, logger, app, locals: app.locals as AppLocals };
    }
    await connectDatabaseCached(runtime.env.MONGO_URI, runtime.logger);
    return runtime;
  }

  async function handle(request: Request, context: FunctionContext): Promise<Response> {
    let current: Runtime;
    try {
      current = await start(context.site?.url);
    } catch (error) {
      console.error("API startup failed", error instanceof Error ? error.message : error);
      const requestId = context.requestId || randomUUID();
      const headers = { "x-request-id": requestId };
      if (new URL(request.url).pathname === "/health/ready") {
        return Response.json({ data: { status: "not_ready" }, meta: { requestId } }, { status: 503, headers });
      }
      return Response.json(
        { error: { code: ErrorCode.INTERNAL_ERROR, message: "The service is temporarily unavailable", details: [], requestId } },
        { status: 503, headers },
      );
    }

    const { app, locals, logger } = current;
    if (Date.now() - lastExpiry >= (overrides.expiryIntervalMs ?? EXPIRY_INTERVAL_MS)) {
      lastExpiry = Date.now();
      await expire(locals).catch((error: unknown) => logger.error({ err: error }, "Reservation expiry failed"));
    }

    const adapter = serverless(app, { binary: ["image/*", "application/pdf", "font/*", "application/octet-stream"] });
    const response = await withLambda(async (event, lambdaContext) => {
      // Drop forwarded IPs and Netlify's internal headers, which can carry access tokens.
      for (const name of Object.keys(event.headers)) {
        if (name === "x-forwarded-for" || name.startsWith("x-nf-")) {
          delete event.headers[name];
          delete event.multiValueHeaders[name];
        }
      }
      const result = (await adapter(
        {
          ...event,
          // The v2 event shape keeps the original query string intact.
          version: "2.0",
          rawPath: event.path,
          rawQueryString: event.rawQuery,
          requestContext: { http: { method: event.httpMethod, sourceIp: context.ip || "127.0.0.1" } },
        },
        lambdaContext,
      )) as HandlerResponse;
      if ([204, 205, 304].includes(result.statusCode)) {
        return { statusCode: result.statusCode, headers: result.headers ?? {} };
      }
      return result;
    })(request, context);

    if (WRITE_METHODS.has(request.method) && response.status < 400) {
      context.waitUntil(
        locals.notifications
          .publishPending()
          .catch((error: unknown) => logger.error({ err: error }, "Outbox publish failed")),
      );
    }
    return response;
  }

  async function maintenance(context?: Partial<FunctionContext>) {
    const { locals, logger } = await start(context?.site?.url);
    const expired = await expire(locals);
    const outbox = await locals.notifications.publishPending();
    logger.info({ ...expired, published: outbox.published }, "Maintenance finished");
    return { ...expired, published: outbox.published };
  }

  return { handle, maintenance };
}

const handlers = createServerlessHandlers();
export const handleRequest = handlers.handle;
export const runMaintenance = handlers.maintenance;

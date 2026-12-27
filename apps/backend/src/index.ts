import { createServer } from "node:http";
import { createApp, type AppLocals } from "./app.js";
import { loadConfig } from "./config/env.js";
import { createLogger } from "./config/logger.js";
import { connectDatabase, disconnectDatabase } from "./db/connect.js";
import { bootstrapPlatformAdmin } from "./modules/platform/bootstrap.js";
import { attachRealtime } from "./realtime.js";

async function main() {
  const env = loadConfig();
  const logger = createLogger(env);
  await connectDatabase(env.MONGO_URI, logger);
  await bootstrapPlatformAdmin(env, logger);

  const app = createApp(env, logger);
  const locals = app.locals as AppLocals;
  const httpServer = createServer(app);
  const io = attachRealtime(httpServer, env, logger, locals.authService, locals.businessService, locals.notifications);
  httpServer.listen(env.PORT, () => {
    logger.info({ port: env.PORT }, "API listening");
  });

  const expiryTimer = setInterval(() => {
    void locals.inventoryService
      .expireDueReservations()
      .then(() => locals.orderService.expirePendingOrders())
      .catch((error: unknown) => {
        logger.error({ err: error }, "Reservation expiry failed");
      });
  }, 60_000);
  const outboxTimer = setInterval(() => {
    void locals.notifications.publishPending().catch((error: unknown) => {
      logger.error({ err: error }, "Outbox publish failed");
    });
  }, 2_000);

  const shutdown = (signal: string) => {
    logger.info({ signal }, "Shutting down");
    clearInterval(expiryTimer);
    clearInterval(outboxTimer);
    io.close();
    httpServer.close(() => {
      void disconnectDatabase().finally(() => {
        process.exit(0);
      });
    });
    setTimeout(() => {
      logger.error("Forced shutdown after timeout");
      process.exit(1);
    }, 10_000).unref();
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

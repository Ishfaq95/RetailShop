import cors from "cors";
import express from "express";
import rateLimit, { type Store } from "express-rate-limit";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import swaggerUi from "swagger-ui-express";
import { ErrorCode } from "@retail/shared";
import { isSwaggerEnabled, type Env } from "./config/env.js";
import type { Logger } from "./config/logger.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";
import { requestIdMiddleware } from "./middleware/requestId.js";
import { AuthService } from "./modules/auth/auth.service.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { BusinessService } from "./modules/business/business.service.js";
import {
  createBusinessRouter,
  createPlatformRouter,
  createPublicShopRouter,
} from "./modules/business/business.routes.js";
import { createHealthRouter } from "./modules/health/health.routes.js";
import { RoleService } from "./modules/staff/role.service.js";
import { StaffService } from "./modules/staff/staff.service.js";
import { createStaffRouter } from "./modules/staff/staff.routes.js";
import { CatalogService } from "./modules/catalog/catalog.service.js";
import { createCatalogRouter, createPublicCatalogRouter } from "./modules/catalog/catalog.routes.js";
import { InventoryService } from "./modules/inventory/inventory.service.js";
import { createInventoryRouter } from "./modules/inventory/inventory.routes.js";
import { PurchasingService } from "./modules/purchasing/purchasing.service.js";
import { createPurchasingRouter } from "./modules/purchasing/purchasing.routes.js";
import { CustomerService } from "./modules/customers/customer.service.js";
import { createCustomerRouter } from "./modules/customers/customer.routes.js";
import { SaleService } from "./modules/sales/sale.service.js";
import { createSaleRouter } from "./modules/sales/sale.routes.js";
import { OrderService } from "./modules/orders/order.service.js";
import { createCustomerOrderRouter, createStaffOrderRouter } from "./modules/orders/order.routes.js";
import { DeliveryService } from "./modules/delivery/delivery.service.js";
import { createDeliveryRouter } from "./modules/delivery/delivery.routes.js";
import { createPaymentGateway } from "./modules/payments/payment.gateway.js";
import { PaymentService } from "./modules/payments/payment.service.js";
import { createPaymentRouter, createPaymentWebhookRouter } from "./modules/payments/payment.routes.js";
import { createCheckoutPageRouter, createCheckoutRouter } from "./modules/payments/checkout.routes.js";
import { AccountingService } from "./modules/accounting/accounting.service.js";
import { createAccountingRouter } from "./modules/accounting/accounting.routes.js";
import { ReportService } from "./modules/reports/report.service.js";
import { createReportRouter } from "./modules/reports/report.routes.js";
import { LocalDiskStorage } from "./modules/storage/localDiskStorage.js";
import type { ObjectStorage } from "./modules/storage/objectStorage.js";
import { NotificationService } from "./modules/notifications/notification.service.js";
import { createNotificationRouter } from "./modules/notifications/notification.routes.js";
import { createPushProvider } from "./modules/notifications/push.provider.js";
import { createMailer, type Mailer } from "./modules/mail/mailer.js";
import { openApiDocument } from "./openapi/document.js";

export type AppLocals = {
  authService: AuthService;
  businessService: BusinessService;
  notifications: NotificationService;
  inventoryService: InventoryService;
  orderService: OrderService;
  mailer: Mailer;
};

export function createApp(
  env: Env,
  logger: Logger,
  options: { storage?: ObjectStorage; authRateLimitStore?: Store; mailer?: Mailer } = {},
) {
  const app = express();
  const mailer = options.mailer ?? createMailer(env);
  const authService = new AuthService(env, mailer);
  const roleService = new RoleService();
  const storage = options.storage ?? new LocalDiskStorage(env.STORAGE_DIR);
  const accountingService = new AccountingService(storage);
  const reportService = new ReportService(accountingService);
  const businessService = new BusinessService(roleService, accountingService);
  const staffService = new StaffService(env, roleService);
  const catalogService = new CatalogService(storage);
  const inventoryService = new InventoryService(accountingService);
  const purchasingService = new PurchasingService(inventoryService, storage, accountingService);
  const customerService = new CustomerService(accountingService);
  const saleService = new SaleService(inventoryService, customerService, accountingService);
  const orderService = new OrderService(inventoryService, customerService, accountingService);
  const deliveryService = new DeliveryService(orderService, storage);
  const paymentService = new PaymentService(
    customerService,
    storage,
    createPaymentGateway(env),
    accountingService,
    env,
    inventoryService,
  );
  const notificationService = new NotificationService(createPushProvider(env.NODE_ENV));

  app.disable("x-powered-by");
  if (env.TRUST_PROXY) {
    app.set("trust proxy", 1);
  }
  app.use(requestIdMiddleware);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId,
    }),
  );
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          "form-action": [
            "'self'",
            "https://sandbox.jazzcash.com.pk",
            "https://payments.jazzcash.com.pk",
            "https://easypaystg.easypaisa.com.pk",
            "https://easypay.easypaisa.com.pk",
          ],
        },
      },
    }),
  );
  app.use(
    cors({
      origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
    }),
  );
  app.use(
    express.json({
      limit: "1mb",
      verify: (req, _res, buf) => {
        (req as express.Request).rawBody = buf;
      },
    }),
  );
  app.use(express.urlencoded({ extended: false }));

  app.use(createHealthRouter());
  if (isSwaggerEnabled(env)) {
    app.use(
      "/api/docs",
      swaggerUi.serve,
      swaggerUi.setup(openApiDocument, {
        customSiteTitle: "Retail Shop Management API",
        swaggerOptions: {
          persistAuthorization: true,
          displayRequestDuration: true,
          tryItOutEnabled: true,
          docExpansion: "list",
          filter: true,
          tagsSorter: "alpha",
          operationsSorter: "alpha",
        },
      }),
    );
    app.get("/api/docs.json", (_req, res) => {
      res.json(openApiDocument);
    });
  }

  const rateLimitHandler = (message: string) => (req: express.Request, res: express.Response) => {
    res.status(429).json({
      error: {
        code: ErrorCode.RATE_LIMITED,
        message,
        details: [],
        requestId: req.requestId,
      },
    });
  };

  const authLimiter = rateLimit({
    windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS,
    max: env.NODE_ENV === "test" && env.AUTH_RATE_LIMIT_MAX === 20 ? 1000 : env.AUTH_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: rateLimitHandler("Too many authentication attempts"),
    ...(options.authRateLimitStore ? { store: options.authRateLimitStore } : {}),
  });
  const publicLimiter = rateLimit({
    windowMs: env.PUBLIC_RATE_LIMIT_WINDOW_MS,
    max: env.NODE_ENV === "test" && env.PUBLIC_RATE_LIMIT_MAX === 120 ? 1000 : env.PUBLIC_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: rateLimitHandler("Too many public requests"),
  });
  const webhookLimiter = rateLimit({
    windowMs: env.WEBHOOK_RATE_LIMIT_WINDOW_MS,
    max: env.NODE_ENV === "test" && env.WEBHOOK_RATE_LIMIT_MAX === 60 ? 1000 : env.WEBHOOK_RATE_LIMIT_MAX,
    standardHeaders: true,
    legacyHeaders: false,
    handler: rateLimitHandler("Too many webhook requests"),
  });

  app.use("/api/v1/auth/register", authLimiter);
  app.use("/api/v1/auth/login", authLimiter);
  app.use("/api/v1/auth/refresh", authLimiter);
  app.use("/api/v1/auth/password/forgot", authLimiter);
  app.use("/api/v1/auth/password/reset", authLimiter);
  app.use("/api/v1/auth", createAuthRouter(authService, businessService));
  app.use("/api/v1", createBusinessRouter(authService, businessService));
  app.use("/api/v1", createStaffRouter(authService, businessService, staffService, roleService));
  app.use("/api/v1", createCatalogRouter(authService, businessService, catalogService));
  app.use("/api/v1", createInventoryRouter(authService, businessService, inventoryService, orderService));
  app.use("/api/v1", createPurchasingRouter(authService, businessService, purchasingService));
  app.use("/api/v1", createCustomerRouter(authService, businessService, customerService));
  app.use("/api/v1", createSaleRouter(authService, businessService, saleService));
  app.use("/api/v1", createCustomerOrderRouter(authService, orderService, customerService, paymentService));
  app.use("/api/v1", createStaffOrderRouter(authService, businessService, orderService, deliveryService));
  app.use("/api/v1", createDeliveryRouter(authService, businessService, deliveryService));
  app.use("/api/v1", createPaymentRouter(authService, businessService, paymentService));
  app.use("/api/v1/public/checkout", publicLimiter);
  app.use("/api/v1", createCheckoutRouter(authService, paymentService));
  app.use(createCheckoutPageRouter(paymentService));
  app.use("/api/v1/webhooks", webhookLimiter);
  app.use("/api/v1", createPaymentWebhookRouter(paymentService));
  app.use("/api/v1", createAccountingRouter(authService, businessService, accountingService));
  app.use("/api/v1", createReportRouter(authService, businessService, reportService));
  app.use("/api/v1/public", publicLimiter, createPublicShopRouter(businessService, paymentService));
  app.use("/api/v1/public", publicLimiter, createPublicCatalogRouter(catalogService, businessService, inventoryService));
  app.use("/api/v1/platform", createPlatformRouter(authService, businessService));
  app.use("/api/v1", createNotificationRouter(authService, notificationService));
  app.use(notFoundHandler);
  app.use(errorHandler(logger));

  app.locals.authService = authService;
  app.locals.businessService = businessService;
  app.locals.notifications = notificationService;
  app.locals.inventoryService = inventoryService;
  app.locals.orderService = orderService;
  app.locals.mailer = mailer;

  return app;
}

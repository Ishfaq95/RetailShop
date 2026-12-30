import { Router } from "express";
import multer from "multer";
import {
  ErrorCode,
  Permission,
  createCategorySchema,
  createConversionSchema,
  createProductSchema,
  createUnitSchema,
  setPriceSchema,
  updateCategorySchema,
  updateProductSchema,
  variantInputSchema,
} from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { readLimit, readPage, readSearch } from "../../http/pagination.js";
import { sendData } from "../../http/response.js";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requireAnyPermission, requirePermission, requireTenant, requireWritableBusiness } from "../../middleware/tenant.js";
import { validateBody } from "../../middleware/validate.js";
import type { AuthService } from "../auth/auth.service.js";
import type { BusinessService } from "../business/business.service.js";
import type { CatalogService } from "./catalog.service.js";
import type { InventoryService } from "../inventory/inventory.service.js";

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 },
});

export function createCatalogRouter(
  authService: AuthService,
  businessService: BusinessService,
  catalogService: CatalogService,
) {
  const router = Router();
  const auth = requireAuth(authService);
  const tenant = requireTenant(businessService);

  router.get(
    "/categories",
    auth,
    tenant,
    requireAnyPermission(Permission.CATALOG_READ, Permission.POS_SELL),
    asyncHandler(async (req, res) => {
      sendData(res, await catalogService.listCategories(req.tenant!.businessId));
    }),
  );
  router.post(
    "/categories",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CATALOG_MANAGE),
    validateBody(createCategorySchema),
    asyncHandler(async (req, res) => {
      sendData(res, await catalogService.createCategory(req.tenant!.businessId, req.body), {}, 201);
    }),
  );
  router.patch(
    "/categories/:id",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CATALOG_MANAGE),
    validateBody(updateCategorySchema),
    asyncHandler(async (req, res) => {
      const categoryId = req.params.id;
      if (!categoryId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Category id is required");
      sendData(res, await catalogService.updateCategory(req.tenant!.businessId, categoryId, req.body));
    }),
  );

  router.get(
    "/units",
    auth,
    tenant,
    requirePermission(Permission.CATALOG_READ),
    asyncHandler(async (req, res) => {
      sendData(res, await catalogService.listUnits(req.tenant!.businessId));
    }),
  );
  router.post(
    "/units",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CATALOG_MANAGE),
    validateBody(createUnitSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await catalogService.createUnit(req.tenant!.businessId, req.body), {}, 201);
    }),
  );
  router.get(
    "/units/conversions",
    auth,
    tenant,
    requirePermission(Permission.CATALOG_READ),
    asyncHandler(async (req, res) => {
      sendData(res, await catalogService.listConversions(req.tenant!.businessId));
    }),
  );
  router.post(
    "/units/conversions",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CATALOG_MANAGE),
    validateBody(createConversionSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await catalogService.createConversion(req.tenant!.businessId, req.body), {}, 201);
    }),
  );

  router.get(
    "/products",
    auth,
    tenant,
    requireAnyPermission(Permission.CATALOG_READ, Permission.POS_SELL),
    asyncHandler(async (req, res) => {
      const page = readPage(req.query.page);
      const limit = readLimit(req.query.limit);
      const q = readSearch(req.query.q);
      const result = await catalogService.listProducts(req.tenant!.businessId, {
        page,
        limit,
        ...(q ? { q } : {}),
      });
      sendData(res, result.products, { page, limit, total: result.total, sort: "name" });
    }),
  );
  router.get(
    "/products/:id",
    auth,
    tenant,
    requireAnyPermission(Permission.CATALOG_READ, Permission.POS_SELL),
    asyncHandler(async (req, res) => {
      const productId = req.params.id;
      if (!productId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Product id is required");
      sendData(res, await catalogService.getProduct(req.tenant!.businessId, productId));
    }),
  );
  router.post(
    "/products",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CATALOG_MANAGE),
    validateBody(createProductSchema),
    asyncHandler(async (req, res) => {
      sendData(res, await catalogService.createProduct(req.tenant!.businessId, req.auth!.userId, req.body), {}, 201);
    }),
  );
  router.patch(
    "/products/:id",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CATALOG_MANAGE),
    validateBody(updateProductSchema),
    asyncHandler(async (req, res) => {
      const productId = req.params.id;
      if (!productId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Product id is required");
      sendData(res, await catalogService.updateProduct(req.tenant!.businessId, productId, req.body));
    }),
  );
  router.post(
    "/products/:id/variants",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CATALOG_MANAGE),
    validateBody(variantInputSchema),
    asyncHandler(async (req, res) => {
      const productId = req.params.id;
      if (!productId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Product id is required");
      sendData(res, await catalogService.addVariant(req.tenant!.businessId, req.auth!.userId, productId, req.body), {}, 201);
    }),
  );
  router.post(
    "/products/:id/images",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.CATALOG_MANAGE),
    upload.single("image"),
    asyncHandler(async (req, res) => {
      const productId = req.params.id;
      if (!productId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Product id is required");
      if (!req.file) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "An image file is required");
      }
      sendData(
        res,
        await catalogService.addProductImage(req.tenant!.businessId, req.auth!.userId, productId, {
          buffer: req.file.buffer,
          mimetype: req.file.mimetype,
          size: req.file.size,
        }),
        {},
        201,
      );
    }),
  );

  router.get(
    "/files/:id",
    auth,
    tenant,
    requireAnyPermission(Permission.CATALOG_READ, Permission.POS_SELL),
    asyncHandler(async (req, res) => {
      const fileId = req.params.id;
      if (!fileId) throw new AppError(ErrorCode.VALIDATION_ERROR, "File id is required");
      const file = await catalogService.readStaffFile(req.tenant!.businessId, fileId);
      res.setHeader("Content-Type", file.mime);
      res.setHeader("Cache-Control", "private, max-age=300");
      res.send(file.body);
    }),
  );

  router.get(
    "/prices",
    auth,
    tenant,
    requirePermission(Permission.CATALOG_READ),
    asyncHandler(async (req, res) => {
      const variantId = typeof req.query.variantId === "string" ? req.query.variantId : undefined;
      sendData(res, await catalogService.listPrices(req.tenant!.businessId, variantId));
    }),
  );
  router.post(
    "/prices",
    auth,
    tenant,
    requireWritableBusiness,
    requirePermission(Permission.PRICES_MANAGE),
    validateBody(setPriceSchema),
    asyncHandler(async (req, res) => {
      sendData(
        res,
        await catalogService.setPrice(req.tenant!.businessId, req.auth!.userId, req.body, req.tenant!.allowedBranchIds),
      );
    }),
  );
  router.get(
    "/prices/resolve",
    auth,
    tenant,
    requirePermission(Permission.CATALOG_READ),
    asyncHandler(async (req, res) => {
      const variantId = typeof req.query.variantId === "string" ? req.query.variantId : "";
      const branchId = typeof req.query.branchId === "string" ? req.query.branchId : undefined;
      if (!variantId) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "variantId is required");
      }
      sendData(
        res,
        await catalogService.resolvePrice(
          req.tenant!.businessId,
          variantId,
          branchId,
          req.tenant!.allowedBranchIds,
        ),
      );
    }),
  );

  return router;
}

export function createPublicCatalogRouter(
  catalogService: CatalogService,
  businessService: BusinessService,
  inventoryService: InventoryService,
) {
  const router = Router();
  router.get(
    "/shops/:slug/categories",
    asyncHandler(async (req, res) => {
      const slug = req.params.slug;
      if (!slug) throw new AppError(ErrorCode.VALIDATION_ERROR, "Shop slug is required");
      const businessId = await businessService.getPublicBusinessId(slug);
      const categories = await catalogService.listCategories(businessId);
      sendData(
        res,
        categories.filter((category) => category.active),
      );
    }),
  );
  router.get(
    "/shops/:slug/products",
    asyncHandler(async (req, res) => {
      const slug = req.params.slug;
      if (!slug) throw new AppError(ErrorCode.VALIDATION_ERROR, "Shop slug is required");
      const businessId = await businessService.getPublicBusinessId(slug);
      const page = readPage(req.query.page);
      const limit = readLimit(req.query.limit);
      const q = readSearch(req.query.q);
      const result = await catalogService.listProducts(businessId, {
        customerVisibleOnly: true,
        page,
        limit,
        ...(q ? { q } : {}),
      });
      sendData(res, await inventoryService.attachPublicStock(businessId, result.products), {
        page,
        limit,
        total: result.total,
        sort: "name",
      });
    }),
  );
  router.get(
    "/files/:id",
    asyncHandler(async (req, res) => {
      const fileId = req.params.id;
      if (!fileId) throw new AppError(ErrorCode.VALIDATION_ERROR, "File id is required");
      const file = await catalogService.readPublicFile(fileId);
      res.setHeader("Content-Type", file.mime);
      res.setHeader("Cache-Control", "public, max-age=300");
      res.send(file.body);
    }),
  );
  return router;
}

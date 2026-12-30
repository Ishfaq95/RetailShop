import { randomUUID } from "node:crypto";
import mongoose from "mongoose";
import {
  ErrorCode,
  type CreateCategoryInput,
  type CreateConversionInput,
  type CreateProductInput,
  type CreateUnitInput,
  type SetPriceInput,
  type VariantInput,
  type UpdateCategoryInput,
  type UpdateProductInput,
} from "@retail/shared";
import { withTransaction } from "../../db/connect.js";
import { AppError } from "../../http/appError.js";
import { escapeRegex, pageSkip } from "../../http/pagination.js";
import { BranchModel } from "../business/branch.model.js";
import { FileModel } from "../storage/file.model.js";
import { requireMatchingFileMime } from "../storage/fileType.js";
import type { ObjectStorage } from "../storage/objectStorage.js";
import {
  BranchPriceOverrideModel,
  CategoryModel,
  CostHistoryModel,
  PriceHistoryModel,
  ProductModel,
  ProductVariantModel,
  UnitConversionModel,
  UnitModel,
} from "./catalog.models.js";

const allowedImageMimes = new Set(["image/jpeg", "image/png", "image/webp"]);
const maxImageBytes = 2 * 1024 * 1024;

export class CatalogService {
  constructor(private readonly storage: ObjectStorage) {}

  async listCategories(businessId: string) {
    const categories = await CategoryModel.find({ businessId }).sort({ sortOrder: 1, name: 1 });
    return categories.map((category) => ({
      id: category._id.toString(),
      name: category.name,
      parentId: category.parentId?.toString() ?? null,
      sortOrder: category.sortOrder,
      active: category.active,
    }));
  }

  async createCategory(businessId: string, input: CreateCategoryInput) {
    if (input.parentId) {
      await this.requireCategory(businessId, input.parentId);
    }
    try {
      const category = await CategoryModel.create({
        businessId,
        name: input.name,
        sortOrder: input.sortOrder,
        ...(input.parentId ? { parentId: input.parentId } : {}),
      });
      return { id: category._id.toString(), name: category.name };
    } catch (error) {
      if (this.isDuplicate(error)) {
        throw new AppError(ErrorCode.CONFLICT, "A category with this name already exists");
      }
      throw error;
    }
  }

  async updateCategory(businessId: string, categoryId: string, input: UpdateCategoryInput) {
    const category = await this.requireCategory(businessId, categoryId);
    if (input.parentId) {
      if (input.parentId === categoryId) {
        throw new AppError(ErrorCode.VALIDATION_ERROR, "A category cannot be its own parent");
      }
      await this.requireCategory(businessId, input.parentId);
      category.parentId = new mongoose.Types.ObjectId(input.parentId);
    }
    if (input.parentId === null) {
      category.set("parentId", undefined);
    }
    if (input.name) category.name = input.name;
    if (input.sortOrder !== undefined) category.sortOrder = input.sortOrder;
    if (input.active !== undefined) category.active = input.active;
    await category.save();
    return { id: category._id.toString(), name: category.name, active: category.active };
  }

  async listUnits(businessId: string) {
    const units = await UnitModel.find({ businessId }).sort({ code: 1 });
    return units.map((unit) => ({
      id: unit._id.toString(),
      name: unit.name,
      code: unit.code,
      dimension: unit.dimension,
      precision: unit.precision,
    }));
  }

  async createUnit(businessId: string, input: CreateUnitInput) {
    try {
      const unit = await UnitModel.create({ ...input, businessId, code: input.code.toUpperCase() });
      return { id: unit._id.toString(), code: unit.code };
    } catch (error) {
      if (this.isDuplicate(error)) {
        throw new AppError(ErrorCode.CONFLICT, "A unit with this code already exists");
      }
      throw error;
    }
  }

  async listConversions(businessId: string) {
    const conversions = await UnitConversionModel.find({ businessId });
    return conversions.map((conversion) => ({
      id: conversion._id.toString(),
      fromUnitId: conversion.fromUnitId.toString(),
      toUnitId: conversion.toUnitId.toString(),
      factor: conversion.factor.toString(),
    }));
  }

  async createConversion(businessId: string, input: CreateConversionInput) {
    if (input.fromUnitId === input.toUnitId) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "A unit cannot convert to itself");
    }
    const from = await this.requireUnit(businessId, input.fromUnitId);
    const to = await this.requireUnit(businessId, input.toUnitId);
    if (from.dimension !== to.dimension) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Units must share the same dimension");
    }
    this.assertPrecision(input.factor, Math.max(from.precision, to.precision));
    try {
      const conversion = await UnitConversionModel.create({
        businessId,
        fromUnitId: input.fromUnitId,
        toUnitId: input.toUnitId,
        factor: mongoose.Types.Decimal128.fromString(input.factor),
      });
      return { id: conversion._id.toString(), factor: input.factor };
    } catch (error) {
      if (this.isDuplicate(error)) {
        throw new AppError(ErrorCode.CONFLICT, "This unit conversion already exists");
      }
      throw error;
    }
  }

  async listProducts(
    businessId: string,
    query: { customerVisibleOnly?: boolean; q?: string; page: number; limit: number },
  ) {
    const customerVisibleOnly = query.customerVisibleOnly === true;
    const filter: Record<string, unknown> = customerVisibleOnly
      ? { businessId, active: true, customerVisible: true }
      : { businessId };
    if (query.q) {
      const skuMatches = await ProductVariantModel.find({
        businessId,
        sku: { $regex: escapeRegex(query.q), $options: "i" },
        ...(customerVisibleOnly ? { active: true } : {}),
      }).select("productId");
      filter.$or = [
        { name: { $regex: escapeRegex(query.q), $options: "i" } },
        { _id: { $in: skuMatches.map((variant) => variant.productId) } },
      ];
    }
    const [total, products] = await Promise.all([
      ProductModel.countDocuments(filter),
      ProductModel.find(filter)
        .sort({ name: 1 })
        .skip(pageSkip(query.page, query.limit))
        .limit(query.limit),
    ]);
    const variants = await ProductVariantModel.find({
      businessId,
      productId: { $in: products.map((product) => product._id) },
      ...(customerVisibleOnly ? { active: true } : {}),
    });
    return {
      total,
      products: products.map((product) => this.toPublicProduct(product, variants, customerVisibleOnly)),
    };
  }

  async getProduct(businessId: string, productId: string) {
    const product = await ProductModel.findOne({ _id: productId, businessId });
    if (!product) {
      throw new AppError(ErrorCode.NOT_FOUND, "Product was not found");
    }
    const variants = await ProductVariantModel.find({ businessId, productId: product._id });
    return this.toPublicProduct(product, variants, false);
  }

  async createProduct(businessId: string, actorId: string, input: CreateProductInput) {
    await this.requireUnit(businessId, input.baseUnitId);
    if (input.saleUnitId) await this.requireSaleOrPurchaseUnit(businessId, input.baseUnitId, input.saleUnitId);
    if (input.purchaseUnitId) {
      await this.requireSaleOrPurchaseUnit(businessId, input.baseUnitId, input.purchaseUnitId);
    }
    if (input.categoryId) await this.requireCategory(businessId, input.categoryId);

    return withTransaction(async (session) => {
      const [product] = await ProductModel.create(
        [
          {
            businessId,
            name: input.name,
            baseUnitId: input.baseUnitId,
            trackInventory: input.trackInventory,
            customerVisible: input.customerVisible,
            images: [],
            ...(input.description ? { description: input.description } : {}),
            ...(input.categoryId ? { categoryId: input.categoryId } : {}),
            ...(input.saleUnitId ? { saleUnitId: input.saleUnitId } : {}),
            ...(input.purchaseUnitId ? { purchaseUnitId: input.purchaseUnitId } : {}),
            ...(input.taxClass ? { taxClass: input.taxClass } : {}),
          },
        ],
        { session },
      );
      if (!product) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create product");
      }

      const variants = [];
      for (const variant of input.variants) {
        variants.push(
          await this.createVariant(businessId, product._id.toString(), actorId, variant, session),
        );
      }
      return { id: product._id.toString(), name: product.name, variants };
    });
  }

  async updateProduct(businessId: string, productId: string, input: UpdateProductInput) {
    const product = await ProductModel.findOne({ _id: productId, businessId });
    if (!product) {
      throw new AppError(ErrorCode.NOT_FOUND, "Product was not found");
    }
    if (input.categoryId) await this.requireCategory(businessId, input.categoryId);
    if (input.name) product.name = input.name;
    if (input.description !== undefined) product.description = input.description;
    if (input.customerVisible !== undefined) product.customerVisible = input.customerVisible;
    if (input.active !== undefined) product.active = input.active;
    if (input.taxClass === null) product.set("taxClass", undefined);
    if (typeof input.taxClass === "string") product.taxClass = input.taxClass;
    if (input.categoryId === null) product.set("categoryId", undefined);
    if (input.categoryId) product.categoryId = new mongoose.Types.ObjectId(input.categoryId);
    if (input.imageUrls) product.imageUrls = input.imageUrls;
    await product.save();
    return { id: product._id.toString(), name: product.name, active: product.active };
  }

  async addVariant(businessId: string, actorId: string, productId: string, input: VariantInput) {
    const product = await ProductModel.findOne({ _id: productId, businessId });
    if (!product) {
      throw new AppError(ErrorCode.NOT_FOUND, "Product was not found");
    }
    return withTransaction(async (session) => this.createVariant(businessId, productId, actorId, input, session));
  }

  async addProductImage(
    businessId: string,
    actorId: string,
    productId: string,
    file: { buffer: Buffer; mimetype: string; size: number },
  ) {
    const product = await ProductModel.findOne({ _id: productId, businessId });
    if (!product) {
      throw new AppError(ErrorCode.NOT_FOUND, "Product was not found");
    }
    requireMatchingFileMime(
      file.buffer,
      file.mimetype,
      allowedImageMimes,
      "Only JPEG, PNG, and WebP images are allowed",
    );
    if (file.size <= 0 || file.size > maxImageBytes) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Image must be between 1 byte and 2 MB");
    }
    if ((product.images ?? []).length >= 8) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "A product can have at most 8 images");
    }

    const extension = file.mimetype === "image/png" ? "png" : file.mimetype === "image/webp" ? "webp" : "jpg";
    const storageKey = `${businessId}/products/${productId}/${randomUUID()}.${extension}`;
    const stored = await this.storage.put(storageKey, file.buffer, file.mimetype);
    const record = await FileModel.create({
      businessId,
      ownerType: "product",
      ownerId: product._id,
      storageKey: stored.key,
      mime: stored.mime,
      size: stored.size,
      checksum: stored.checksum,
      createdBy: actorId,
    });
    product.images = [...(product.images ?? []), record._id];
    await product.save();
    return {
      fileId: record._id.toString(),
      url: `/api/v1/files/${record._id.toString()}`,
    };
  }

  async readStaffFile(businessId: string, fileId: string) {
    const file = await FileModel.findOne({ _id: fileId, businessId, ownerType: "product" });
    if (!file) {
      throw new AppError(ErrorCode.NOT_FOUND, "File was not found");
    }
    return { mime: file.mime, body: await this.storage.read(file.storageKey) };
  }

  async readPublicFile(fileId: string) {
    const file = await FileModel.findById(fileId);
    if (!file || file.ownerType !== "product") {
      throw new AppError(ErrorCode.NOT_FOUND, "File was not found");
    }
    const product = await ProductModel.findOne({
      _id: file.ownerId,
      businessId: file.businessId,
      active: true,
      customerVisible: true,
    });
    if (!product || !(product.images ?? []).some((imageId) => imageId.toString() === fileId)) {
      throw new AppError(ErrorCode.NOT_FOUND, "File was not found");
    }
    return { mime: file.mime, body: await this.storage.read(file.storageKey) };
  }

  async listPrices(businessId: string, variantId?: string) {
    const history = await PriceHistoryModel.find({
      businessId,
      ...(variantId ? { variantId } : {}),
    }).sort({ effectiveFrom: -1 });
    return history.map((row) => ({
      id: row._id.toString(),
      variantId: row.variantId.toString(),
      branchId: row.branchId?.toString() ?? null,
      priceMinor: row.priceMinor,
      effectiveFrom: row.effectiveFrom,
      effectiveTo: row.effectiveTo ?? null,
    }));
  }

  async setPrice(businessId: string, actorId: string, input: SetPriceInput, allowedBranchIds: string[]) {
    const variant = await ProductVariantModel.findOne({ _id: input.variantId, businessId });
    if (!variant) {
      throw new AppError(ErrorCode.NOT_FOUND, "Variant was not found");
    }

    if (input.branchId) {
      if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(input.branchId)) {
        throw new AppError(ErrorCode.BRANCH_FORBIDDEN, "You do not have access to this branch");
      }
      const branch = await BranchModel.findOne({ _id: input.branchId, businessId });
      if (!branch) {
        throw new AppError(ErrorCode.NOT_FOUND, "Branch was not found");
      }
      await BranchPriceOverrideModel.findOneAndUpdate(
        { businessId, branchId: input.branchId, variantId: input.variantId },
        { priceMinor: input.priceMinor },
        { upsert: true, returnDocument: "after" },
      );
    } else {
      variant.defaultPriceMinor = input.priceMinor;
      await variant.save();
    }

    const now = new Date();
    await PriceHistoryModel.updateMany(
      {
        businessId,
        variantId: input.variantId,
        branchId: input.branchId ?? { $exists: false },
        effectiveTo: { $exists: false },
      },
      { effectiveTo: now },
    );
    await PriceHistoryModel.create({
      businessId,
      variantId: input.variantId,
      priceMinor: input.priceMinor,
      effectiveFrom: now,
      changedBy: actorId,
      ...(input.branchId ? { branchId: input.branchId } : {}),
    });

    return this.resolvePrice(businessId, input.variantId, input.branchId, allowedBranchIds);
  }

  async resolvePrice(businessId: string, variantId: string, branchId?: string, allowedBranchIds: string[] = []) {
    const variant = await ProductVariantModel.findOne({ _id: variantId, businessId });
    if (!variant) {
      throw new AppError(ErrorCode.NOT_FOUND, "Variant was not found");
    }
    if (branchId) {
      if (allowedBranchIds.length > 0 && !allowedBranchIds.includes(branchId)) {
        throw new AppError(ErrorCode.BRANCH_FORBIDDEN, "You do not have access to this branch");
      }
      const branch = await BranchModel.findOne({ _id: branchId, businessId });
      if (!branch) {
        throw new AppError(ErrorCode.NOT_FOUND, "Branch was not found");
      }
      const override = await BranchPriceOverrideModel.findOne({ businessId, branchId, variantId });
      if (override) {
        return { variantId, branchId, priceMinor: override.priceMinor, source: "branch" as const };
      }
    }
    return {
      variantId,
      branchId: branchId ?? null,
      priceMinor: variant.defaultPriceMinor,
      source: "default" as const,
    };
  }

  private async createVariant(
    businessId: string,
    productId: string,
    actorId: string,
    input: CreateProductInput["variants"][number],
    session: mongoose.ClientSession,
  ) {
    try {
      const [variant] = await ProductVariantModel.create(
        [
          {
            businessId,
            productId,
            sku: input.sku,
            options: input.options,
            defaultPriceMinor: input.defaultPriceMinor,
            ...(input.barcode ? { barcode: input.barcode } : {}),
            ...(input.costMinor !== undefined ? { costMinor: input.costMinor } : {}),
            ...(input.lowStockThreshold
              ? { lowStockThreshold: mongoose.Types.Decimal128.fromString(input.lowStockThreshold) }
              : {}),
          },
        ],
        { session },
      );
      if (!variant) {
        throw new AppError(ErrorCode.INTERNAL_ERROR, "Unable to create variant");
      }
      await PriceHistoryModel.create(
        [
          {
            businessId,
            variantId: variant._id,
            priceMinor: input.defaultPriceMinor,
            effectiveFrom: new Date(),
            changedBy: actorId,
          },
        ],
        { session },
      );
      if (input.costMinor !== undefined) {
        await CostHistoryModel.create(
          [
            {
              businessId,
              variantId: variant._id,
              costMinor: input.costMinor,
              changedBy: actorId,
            },
          ],
          { session },
        );
      }
      return this.toPublicVariant(variant, false);
    } catch (error) {
      if (this.isDuplicate(error)) {
        throw new AppError(ErrorCode.CONFLICT, "SKU or barcode already exists in this business");
      }
      throw error;
    }
  }

  private toPublicProduct(
    product: {
      _id: { toString(): string };
      name: string;
      description?: string | null;
      categoryId?: { toString(): string } | null;
      baseUnitId: { toString(): string };
      saleUnitId?: { toString(): string } | null;
      purchaseUnitId?: { toString(): string } | null;
      trackInventory: boolean;
      customerVisible: boolean;
      active: boolean;
      taxClass?: string | null;
      images?: Array<{ toString(): string }>;
      imageUrls?: string[];
    },
    variants: Array<{
      productId: { toString(): string };
      _id: { toString(): string };
      sku: string;
      barcode?: string | null;
      defaultPriceMinor: number;
      costMinor?: number | null;
      active: boolean;
      lowStockThreshold?: { toString(): string } | null;
      options?: Map<string, string> | Record<string, string>;
    }>,
    customerVisibleOnly: boolean,
  ) {
    return {
      id: product._id.toString(),
      name: product.name,
      description: product.description ?? null,
      categoryId: product.categoryId?.toString() ?? null,
      baseUnitId: product.baseUnitId.toString(),
      saleUnitId: product.saleUnitId?.toString() ?? null,
      purchaseUnitId: product.purchaseUnitId?.toString() ?? null,
      trackInventory: product.trackInventory,
      customerVisible: product.customerVisible,
      active: product.active,
      taxClass: product.taxClass ?? null,
      images: [
        ...(product.imageUrls ?? [])
          .filter((url) => url.trim().length > 0)
          .map((url, index) => ({
            fileId: `url-${index}`,
            url,
          })),
        ...(product.images ?? []).map((fileId) => ({
          fileId: fileId.toString(),
          url: customerVisibleOnly
            ? `/api/v1/public/files/${fileId.toString()}`
            : `/api/v1/files/${fileId.toString()}`,
        })),
      ],
      variants: variants
        .filter((variant) => variant.productId.toString() === product._id.toString())
        .map((variant) => this.toPublicVariant(variant, customerVisibleOnly)),
    };
  }

  private toPublicVariant(
    variant: {
      _id: { toString(): string };
      sku: string;
      barcode?: string | null;
      defaultPriceMinor: number;
      costMinor?: number | null;
      active: boolean;
      lowStockThreshold?: { toString(): string } | null;
      options?: Map<string, string> | Record<string, string>;
    },
    hideCost: boolean,
  ) {
    const options =
      variant.options instanceof Map ? Object.fromEntries(variant.options.entries()) : (variant.options ?? {});
    return {
      id: variant._id.toString(),
      sku: variant.sku,
      barcode: variant.barcode ?? null,
      options,
      defaultPriceMinor: variant.defaultPriceMinor,
      lowStockThreshold: variant.lowStockThreshold?.toString() ?? null,
      active: variant.active,
      ...(hideCost ? {} : { costMinor: variant.costMinor ?? null }),
    };
  }

  private async requireCategory(businessId: string, categoryId: string) {
    const category = await CategoryModel.findOne({ _id: categoryId, businessId });
    if (!category) {
      throw new AppError(ErrorCode.NOT_FOUND, "Category was not found");
    }
    return category;
  }

  private async requireUnit(businessId: string, unitId: string) {
    const unit = await UnitModel.findOne({ _id: unitId, businessId });
    if (!unit) {
      throw new AppError(ErrorCode.NOT_FOUND, "Unit was not found");
    }
    return unit;
  }

  private async requireSaleOrPurchaseUnit(businessId: string, baseUnitId: string, unitId: string) {
    if (unitId === baseUnitId) {
      return this.requireUnit(businessId, unitId);
    }
    const unit = await this.requireUnit(businessId, unitId);
    const base = await this.requireUnit(businessId, baseUnitId);
    if (unit.dimension !== base.dimension) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "Sale and purchase units must match the base unit dimension");
    }
    const conversion = await UnitConversionModel.findOne({
      businessId,
      $or: [
        { fromUnitId: unitId, toUnitId: baseUnitId },
        { fromUnitId: baseUnitId, toUnitId: unitId },
      ],
    });
    if (!conversion) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, "A conversion between this unit and the base unit is required");
    }
    return unit;
  }

  private assertPrecision(value: string, precision: number) {
    const fraction = value.split(".")[1] ?? "";
    if (fraction.length > precision) {
      throw new AppError(ErrorCode.VALIDATION_ERROR, `Value exceeds unit precision of ${precision}`);
    }
  }

  private isDuplicate(error: unknown) {
    return Boolean(error && typeof error === "object" && "code" in error && error.code === 11000);
  }
}

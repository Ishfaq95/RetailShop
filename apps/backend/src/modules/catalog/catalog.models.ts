import { Schema, model, type InferSchemaType, type Model, type Types } from "mongoose";

const categorySchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    parentId: { type: Schema.Types.ObjectId, ref: "Category" },
    name: { type: String, required: true, trim: true },
    sortOrder: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
categorySchema.index({ businessId: 1, parentId: 1, name: 1 }, { unique: true });

const unitSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    dimension: { type: String, enum: ["count", "weight", "volume", "length", "other"], required: true },
    precision: { type: Number, required: true },
  },
  { timestamps: true },
);
unitSchema.index({ businessId: 1, code: 1 }, { unique: true });

const conversionSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    fromUnitId: { type: Schema.Types.ObjectId, ref: "Unit", required: true },
    toUnitId: { type: Schema.Types.ObjectId, ref: "Unit", required: true },
    factor: { type: Schema.Types.Decimal128, required: true },
  },
  { timestamps: true },
);
conversionSchema.index({ businessId: 1, fromUnitId: 1, toUnitId: 1 }, { unique: true });

const productSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    name: { type: String, required: true, trim: true },
    description: { type: String, trim: true },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category" },
    baseUnitId: { type: Schema.Types.ObjectId, ref: "Unit", required: true },
    saleUnitId: { type: Schema.Types.ObjectId, ref: "Unit" },
    purchaseUnitId: { type: Schema.Types.ObjectId, ref: "Unit" },
    trackInventory: { type: Boolean, default: true },
    customerVisible: { type: Boolean, default: true },
    active: { type: Boolean, default: true },
    taxClass: { type: String, trim: true },
    images: [{ type: Schema.Types.ObjectId, ref: "StoredFile" }],
    imageUrls: [{ type: String, trim: true }],
  },
  { timestamps: true },
);
productSchema.index({ businessId: 1, name: 1 });

const variantSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    sku: { type: String, required: true, trim: true },
    barcode: { type: String, trim: true },
    options: { type: Map, of: String, default: {} },
    defaultPriceMinor: { type: Number, required: true, min: 0 },
    costMinor: { type: Number, min: 0 },
    lowStockThreshold: { type: Schema.Types.Decimal128 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
variantSchema.index({ businessId: 1, sku: 1 }, { unique: true });
variantSchema.index(
  { businessId: 1, barcode: 1 },
  { unique: true, partialFilterExpression: { barcode: { $type: "string", $gt: "" } } },
);

const priceHistorySchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true, index: true },
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch" },
    priceMinor: { type: Number, required: true, min: 0 },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

const branchPriceSchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    branchId: { type: Schema.Types.ObjectId, ref: "Branch", required: true },
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true },
    priceMinor: { type: Number, required: true, min: 0 },
  },
  { timestamps: true },
);
branchPriceSchema.index({ businessId: 1, branchId: 1, variantId: 1 }, { unique: true });

const costHistorySchema = new Schema(
  {
    businessId: { type: Schema.Types.ObjectId, ref: "Business", required: true },
    variantId: { type: Schema.Types.ObjectId, ref: "ProductVariant", required: true, index: true },
    costMinor: { type: Number, required: true, min: 0 },
    changedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true },
);

export type CategoryDocument = InferSchemaType<typeof categorySchema> & { _id: Types.ObjectId };
export type UnitDocument = InferSchemaType<typeof unitSchema> & { _id: Types.ObjectId };
export type ProductDocument = InferSchemaType<typeof productSchema> & { _id: Types.ObjectId };
export type VariantDocument = {
  _id: Types.ObjectId;
  businessId: Types.ObjectId;
  productId: Types.ObjectId;
  sku: string;
  barcode?: string;
  options: Map<string, string>;
  defaultPriceMinor: number;
  costMinor?: number;
  lowStockThreshold?: { toString(): string };
  active: boolean;
};
type ConversionRecord = {
  businessId: Types.ObjectId;
  fromUnitId: Types.ObjectId;
  toUnitId: Types.ObjectId;
  factor: { toString(): string };
};

export const CategoryModel = model("Category", categorySchema);
export const UnitModel = model("Unit", unitSchema);
export const UnitConversionModel = model("UnitConversion", conversionSchema) as Model<ConversionRecord>;
export const ProductModel = model("Product", productSchema);
export const ProductVariantModel = model("ProductVariant", variantSchema) as unknown as Model<VariantDocument>;
export const PriceHistoryModel = model("PriceHistory", priceHistorySchema);
export const BranchPriceOverrideModel = model("BranchPriceOverride", branchPriceSchema);
export const CostHistoryModel = model("CostHistory", costHistorySchema);

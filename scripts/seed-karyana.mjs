const API = "http://127.0.0.1:4000/api/v1";
const OWNER_EMAIL = "karyana.owner@example.com";
const OWNER_PASSWORD = "Password123";
const SHOP_NAME = "Al-Madina Karyana";
const SHOP_SLUG = "al-madina-karyana";

const categories = [
  "Atta & Rice",
  "Daal",
  "Oil & Ghee",
  "Tea & Sugar",
  "Snacks",
  "Dairy & Bakery",
  "Spices",
  "Household",
  "Beverages",
];

const items = [
  { name: "Super Kernel Basmati Rice 5kg", category: "Atta & Rice", sku: "RICE-5KG", priceMinor: 185000, costMinor: 160000, image: "rice.jpg", description: "Long grain basmati rice, 5kg pack." },
  { name: "Chakki Atta 10kg", category: "Atta & Rice", sku: "ATTA-10KG", priceMinor: 145000, costMinor: 125000, image: "atta.jpg", description: "Whole wheat chakki atta, 10kg bag." },
  { name: "Daal Chana 1kg", category: "Daal", sku: "DAAL-CHANA-1KG", priceMinor: 32000, costMinor: 27000, image: "daal-chana.jpg", description: "Yellow chana daal, 1kg pack." },
  { name: "Cooking Oil 1L", category: "Oil & Ghee", sku: "OIL-1L", priceMinor: 52000, costMinor: 46000, image: "cooking-oil.jpg", description: "Cooking oil bottle, 1 litre." },
  { name: "Banaspati Ghee 1kg", category: "Oil & Ghee", sku: "GHEE-1KG", priceMinor: 68000, costMinor: 60000, image: "ghee.jpg", description: "Banaspati ghee tin, 1kg." },
  { name: "Black Tea 190g", category: "Tea & Sugar", sku: "TEA-190G", priceMinor: 28000, costMinor: 23000, image: "tea.jpg", description: "Black tea pack, 190g." },
  { name: "White Sugar 1kg", category: "Tea & Sugar", sku: "SUGAR-1KG", priceMinor: 18000, costMinor: 15500, image: "sugar.jpg", description: "White sugar, 1kg pack." },
  { name: "Sooper Biscuits", category: "Snacks", sku: "SOOPER-1", priceMinor: 5000, costMinor: 3800, image: "sooper.jpg", description: "Family pack biscuits for tea time." },
  { name: "Potato Chips", category: "Snacks", sku: "CHIPS-1", priceMinor: 5000, costMinor: 3500, image: "chips.jpg", description: "Salted potato chips pack." },
  { name: "Fresh Milk 1L", category: "Dairy & Bakery", sku: "MILK-1L", priceMinor: 22000, costMinor: 19000, image: "milk.jpg", description: "Fresh milk pack, 1 litre." },
  { name: "Bread Loaf", category: "Dairy & Bakery", sku: "BREAD-1", priceMinor: 12000, costMinor: 9000, image: "bread.jpg", description: "Sliced bread loaf." },
  { name: "Eggs Dozen", category: "Dairy & Bakery", sku: "EGGS-12", priceMinor: 36000, costMinor: 30000, image: "eggs.jpg", description: "Farm eggs, dozen pack." },
  { name: "Table Salt 800g", category: "Spices", sku: "SALT-800G", priceMinor: 6000, costMinor: 4000, image: "salt.jpg", description: "Iodized table salt, 800g." },
  { name: "Red Chili Powder 200g", category: "Spices", sku: "CHILI-200G", priceMinor: 14000, costMinor: 11000, image: "chili.jpg", description: "Red chili powder, 200g pack." },
  { name: "Biryani Masala 50g", category: "Spices", sku: "MASALA-50G", priceMinor: 8000, costMinor: 5500, image: "masala.jpg", description: "Biryani masala pack, 50g." },
  { name: "Laundry Detergent 1kg", category: "Household", sku: "SURF-1KG", priceMinor: 35000, costMinor: 29000, image: "surf.jpg", description: "Laundry detergent powder, 1kg." },
  { name: "Bath Soap", category: "Household", sku: "SOAP-1", priceMinor: 9000, costMinor: 6500, image: "soap.jpg", description: "Bath soap bar pack." },
  { name: "Mineral Water 1.5L", category: "Beverages", sku: "WATER-1.5L", priceMinor: 8000, costMinor: 5000, image: "water.jpg", description: "Mineral water bottle, 1.5 litre." },
  { name: "Rose Syrup 800ml", category: "Beverages", sku: "SYRUP-800ML", priceMinor: 28000, costMinor: 23000, image: "rooh-afza.jpg", description: "Rose syrup bottle, 800ml." },
  { name: "Cola 1.5L", category: "Beverages", sku: "COLA-1.5L", priceMinor: 18000, costMinor: 14000, image: "cola.jpg", description: "Cola bottle, 1.5 litre." },
];

async function request(path, { method = "GET", token, body } = {}) {
  const response = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  return { status: response.status, payload };
}

async function requireOk(path, options) {
  const result = await request(path, options);
  if (result.status >= 400) {
    throw new Error(`${options?.method ?? "GET"} ${path} failed: ${result.payload?.error?.message ?? result.status}`);
  }
  return result.payload.data;
}

async function loginOrRegister() {
  const login = await request("/auth/login", {
    method: "POST",
    body: { email: OWNER_EMAIL, password: OWNER_PASSWORD },
  });
  if (login.status === 200) return login.payload.data.tokens.accessToken;
  const registered = await requireOk("/auth/register", {
    method: "POST",
    body: { name: "Karyana Owner", email: OWNER_EMAIL, password: OWNER_PASSWORD },
  });
  return registered.tokens.accessToken;
}

async function ensureShop(token) {
  const me = await requireOk("/auth/me", { token });
  const membership = (me.memberships ?? []).find(
    (item) => item.business?.name === SHOP_NAME || item.business?.slug === SHOP_SLUG,
  );
  if (membership) {
    await requireOk("/businesses/current/switch", {
      method: "POST",
      token,
      body: { businessId: membership.businessId },
    });
    const current = await requireOk("/businesses/current", { token });
    const branches = await requireOk("/branches", { token });
    return { business: current, branchId: branches[0]?.id };
  }

  const created = await requireOk("/businesses", {
    method: "POST",
    token,
    body: {
      name: SHOP_NAME,
      slug: SHOP_SLUG,
      branchName: "Main Branch",
      branchCode: "MAIN",
      branchAddress: "Shop 12, Main Bazaar, Lahore",
    },
  });
  return { business: created.business, branchId: created.branch.id };
}

async function ensureUnit(token) {
  const units = await requireOk("/units", { token });
  const existing = units.find((unit) => unit.code === "PCS");
  if (existing) return existing.id;
  const created = await requireOk("/units", {
    method: "POST",
    token,
    body: { name: "Piece", code: "PCS", dimension: "count", precision: 0 },
  });
  return created.id;
}

async function ensureCategories(token) {
  const existing = await requireOk("/categories", { token });
  const byName = new Map(existing.map((category) => [category.name, category.id]));
  for (const [index, name] of categories.entries()) {
    if (byName.has(name)) continue;
    const created = await requireOk("/categories", {
      method: "POST",
      token,
      body: { name, sortOrder: index },
    });
    byName.set(name, created.id);
  }
  return byName;
}

async function listAllProducts(token) {
  const collected = [];
  let page = 1;
  while (page <= 10) {
    const result = await request(`/products?page=${page}&limit=100`, { token });
    if (result.status >= 400) {
      throw new Error(`GET /products failed: ${result.payload?.error?.message ?? result.status}`);
    }
    collected.push(...(result.payload.data ?? []));
    if ((result.payload.data ?? []).length < 100) break;
    page += 1;
  }
  return collected;
}

async function ensureStock(token, branchId, variantId, costMinor) {
  const balances = await requireOk(`/inventory/balances?branchId=${branchId}`, { token });
  const current = (balances ?? []).find((row) => row.variantId === variantId);
  if (current && Number(current.onHand) > 0) return;
  await requireOk("/inventory/adjustments", {
    method: "POST",
    token,
    body: {
      branchId,
      variantId,
      quantity: "40",
      direction: "increase",
      type: "opening",
      unitCostMinor: costMinor,
    },
  });
}

const token = await loginOrRegister();
const shop = await ensureShop(token);
if (!shop.branchId) throw new Error("Karyana shop branch was not found");

await requireOk("/businesses/current/settings", {
  method: "PATCH",
  token,
  body: {
    delivery: {
      pickupEnabled: true,
      deliveryEnabled: true,
      feeMinor: 5000,
      freeAboveMinor: 200000,
    },
  },
});

const unitId = await ensureUnit(token);
const categoryIds = await ensureCategories(token);
const existingProducts = await listAllProducts(token);
const bySku = new Map();
for (const product of existingProducts) {
  for (const variant of product.variants ?? []) bySku.set(variant.sku, product);
}

for (const item of items) {
  let product = bySku.get(item.sku);
  if (!product) {
    product = await requireOk("/products", {
      method: "POST",
      token,
      body: {
        name: item.name,
        description: item.description,
        categoryId: categoryIds.get(item.category),
        baseUnitId: unitId,
        trackInventory: true,
        customerVisible: true,
        variants: [
          {
            sku: item.sku,
            defaultPriceMinor: item.priceMinor,
            costMinor: item.costMinor,
          },
        ],
      },
    });
  }
  await requireOk(`/products/${product.id}`, {
    method: "PATCH",
    token,
    body: { imageUrls: [`/images/products/${item.image}`] },
  });
  const variantId = product.variants?.[0]?.id;
  if (!variantId) throw new Error(`Variant missing for ${item.sku}`);
  await ensureStock(token, shop.branchId, variantId, item.costMinor);
}

const publicProducts = await requireOk(`/public/shops/${SHOP_SLUG}/products?page=1&limit=100`);
console.log(
  JSON.stringify(
    {
      shop: SHOP_NAME,
      slug: SHOP_SLUG,
      products: publicProducts.length,
      withImages: publicProducts.filter((product) => product.images?.[0]?.url).length,
      sample: publicProducts[0]
        ? { name: publicProducts[0].name, image: publicProducts[0].images?.[0]?.url ?? null }
        : null,
    },
    null,
    2,
  ),
);

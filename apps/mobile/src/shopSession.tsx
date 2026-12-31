import React, { createContext, useContext, useMemo, useState } from "react";
import { api, apiPage } from "./api";
import type { Cart, PublicCategory, PublicProduct, PublicShop, ShopAccount } from "./types";

type ShopValue = {
  shop: PublicShop | null;
  categories: PublicCategory[];
  products: PublicProduct[];
  cart: Cart | null;
  branchId: string | null;
  account: ShopAccount | null;
  setBranchId: (branchId: string) => void;
  openShop: (slug: string) => Promise<void>;
  saveCart: (lines: Cart["lines"]) => Promise<void>;
  loadAccount: () => Promise<void>;
  clearCartLocal: () => void;
};

const ShopContext = createContext<ShopValue | null>(null);

export function ShopProvider({ children }: { children: React.ReactNode }) {
  const [shop, setShop] = useState<PublicShop | null>(null);
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [branchId, setBranchId] = useState<string | null>(null);
  const [account, setAccount] = useState<ShopAccount | null>(null);

  async function openShop(slug: string) {
    const nextShop = await api<PublicShop>(`/api/v1/public/shops/${slug}`, {}, false);
    const [nextCategories, nextProducts, nextCart] = await Promise.all([
      api<PublicCategory[]>(`/api/v1/public/shops/${slug}/categories`, {}, false),
      loadPublicProducts(slug),
      api<Cart>(`/api/v1/customer/carts/${nextShop.id}`),
    ]);
    setShop(nextShop);
    setCategories(nextCategories);
    setProducts(nextProducts);
    setCart(nextCart);
    setBranchId(nextCart.branchId ?? nextShop.branches[0]?.id ?? null);
    setAccount(null);
  }

  async function saveCart(lines: Cart["lines"]) {
    if (!shop || !branchId) throw new Error("Choose a branch before updating the cart");
    const nextCart = await api<Cart>(`/api/v1/customer/carts/${shop.id}`, {
      method: "PUT",
      body: JSON.stringify({
        branchId,
        lines: lines.map((line) => ({ variantId: line.variantId, quantity: line.quantity })),
      }),
    });
    setCart(nextCart);
  }

  async function loadAccount() {
    if (!shop) throw new Error("Open a shop first");
    setAccount(await api<ShopAccount>(`/api/v1/customer/businesses/${shop.id}/account`));
  }

  const value = useMemo<ShopValue>(
    () => ({
      shop,
      categories,
      products,
      cart,
      branchId,
      account,
      setBranchId,
      openShop,
      saveCart,
      loadAccount,
      clearCartLocal: () => {
        if (shop) setCart({ businessId: shop.id, branchId, lines: [] });
      },
    }),
    [shop, categories, products, cart, branchId, account],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

async function loadPublicProducts(slug: string) {
  const collected: PublicProduct[] = [];
  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  while (collected.length < total && page <= 20) {
    const result = await apiPage<PublicProduct[]>(
      `/api/v1/public/shops/${slug}/products?page=${page}&limit=100`,
      {},
      false,
    );
    collected.push(...result.data);
    total = result.meta.total ?? collected.length;
    if (result.data.length === 0) break;
    page += 1;
  }
  return collected;
}

export function useShop() {
  const value = useContext(ShopContext);
  if (!value) throw new Error("ShopProvider is required");
  return value;
}

export function stockLabel(stock?: { available?: string; status?: string }) {
  if (!stock) return "Stock unavailable";
  if (stock.available !== undefined && stock.available !== "") {
    const quantity = Number(stock.available);
    if (Number.isFinite(quantity) && quantity <= 0) return "Out of stock";
    return `Available ${stock.available}`;
  }
  if (stock.status === "out_of_stock") return "Out of stock";
  if (stock.status === "low") return "Low stock";
  if (stock.status === "in_stock" || stock.status === "available") return "In stock";
  return stock.status ?? "Stock unavailable";
}

export function productName(products: PublicProduct[], variantId: string) {
  for (const product of products) {
    if (product.variants.some((variant) => variant.id === variantId)) return product.name;
  }
  return variantId;
}

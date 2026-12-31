import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { apiGet, apiGetPage, apiSend, getAccessToken } from "./api/client";
import type { Cart, PublicCategory, PublicProduct, PublicShop } from "./types";

export { isOutOfStock, stockLabel } from "./stock";

type ShopValue = {
  shop: PublicShop | null;
  categories: PublicCategory[];
  products: PublicProduct[];
  cart: Cart | null;
  branchId: string | null;
  setBranchId: (branchId: string) => void;
  openShop: (slug: string) => Promise<void>;
  saveCart: (lines: Cart["lines"]) => Promise<void>;
  clearCartLocal: () => void;
};

const ShopContext = createContext<ShopValue | null>(null);

export function ShopProvider({ children }: { children: ReactNode }) {
  const [shop, setShop] = useState<PublicShop | null>(null);
  const [categories, setCategories] = useState<PublicCategory[]>([]);
  const [products, setProducts] = useState<PublicProduct[]>([]);
  const [cart, setCart] = useState<Cart | null>(null);
  const [branchId, setBranchId] = useState<string | null>(null);
  const shopRef = useRef<PublicShop | null>(null);
  shopRef.current = shop;

  async function refreshCatalog() {
    const current = shopRef.current;
    if (!current) return;
    const [nextShop, nextProducts] = await Promise.all([
      apiGet<PublicShop>(`/public/shops/${current.slug}`),
      loadPublicProducts(current.slug),
    ]);
    setShop(nextShop);
    setProducts(nextProducts);
  }

  async function openShop(slug: string) {
    const nextShop = await apiGet<PublicShop>(`/public/shops/${slug}`);
    const [nextCategories, nextProducts, nextCart] = await Promise.all([
      apiGet<PublicCategory[]>(`/public/shops/${slug}/categories`),
      loadPublicProducts(slug),
      getAccessToken()
        ? apiGet<Cart>(`/customer/carts/${nextShop.id}`)
        : Promise.resolve({ businessId: nextShop.id, branchId: nextShop.branches[0]?.id ?? null, lines: [] }),
    ]);
    setShop(nextShop);
    setCategories(nextCategories);
    setProducts(nextProducts);
    setCart(nextCart);
    setBranchId(nextCart.branchId ?? nextShop.branches[0]?.id ?? null);
  }

  useEffect(() => {
    if (!shop) return;
    const refresh = () => {
      if (document.visibilityState === "visible") void refreshCatalog();
    };
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [shop?.slug]);

  async function saveCart(lines: Cart["lines"]) {
    if (!getAccessToken()) throw new Error("Sign in to add items to the cart");
    if (!shop || !branchId) throw new Error("Choose a branch before updating the cart");
    const nextCart = await apiSend<Cart>("put", `/customer/carts/${shop.id}`, {
      branchId,
      lines: lines.map((line) => ({ variantId: line.variantId, quantity: line.quantity })),
    });
    setCart(nextCart);
  }

  const value = useMemo<ShopValue>(
    () => ({
      shop,
      categories,
      products,
      cart,
      branchId,
      setBranchId,
      openShop,
      saveCart,
      clearCartLocal: () => {
        if (shop) setCart({ businessId: shop.id, branchId, lines: [] });
      },
    }),
    [shop, categories, products, cart, branchId],
  );

  return <ShopContext.Provider value={value}>{children}</ShopContext.Provider>;
}

async function loadPublicProducts(slug: string) {
  const collected: PublicProduct[] = [];
  let page = 1;
  let total = Number.POSITIVE_INFINITY;
  while (collected.length < total && page <= 20) {
    const result = await apiGetPage<PublicProduct[]>(`/public/shops/${slug}/products`, {
      page: String(page),
      limit: "100",
    });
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

export function productName(products: PublicProduct[], variantId: string) {
  for (const product of products) {
    if (product.variants.some((variant) => variant.id === variantId)) return product.name;
  }
  return variantId;
}

import { useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { apiGet, apiGetPage, apiMessage, apiSend, getAccessToken } from "../api/client";
import { formatPkr } from "../money";
import { isOutOfStock, productName, stockLabel, useShop } from "../shop";
import { onlyAvailableShop } from "../shopDirectory";
import type { Cart, CustomerOrder, PublicProduct, PublicShopListItem } from "../types";
import { useToast } from "../toast";
import { Banner, Button, Field, Input, QueryState, Select, TextArea } from "../ui";

function productImage(product: PublicProduct | undefined) {
  return product?.images[0]?.url ?? null;
}

function variantProduct(products: PublicProduct[], variantId: string) {
  return products.find((product) => product.variants.some((variant) => variant.id === variantId));
}

function cartTotalMinor(cart: Cart | null, products: PublicProduct[]) {
  return (cart?.lines ?? []).reduce((sum, line) => {
    const product = variantProduct(products, line.variantId);
    const variant = product?.variants.find((item) => item.id === line.variantId);
    return sum + (variant ? Math.round(variant.defaultPriceMinor * Number(line.quantity)) : 0);
  }, 0);
}

function CartSummary({ slug }: { slug: string }) {
  const navigate = useNavigate();
  const { cart, products, saveCart } = useShop();
  const [error, setError] = useState<string | null>(null);
  const signedIn = Boolean(getAccessToken());

  async function changeQuantity(variantId: string, nextQuantity: number) {
    try {
      const lines = cart?.lines ?? [];
      if (nextQuantity <= 0) {
        await saveCart(lines.filter((line) => line.variantId !== variantId));
        return;
      }
      await saveCart(lines.map((line) => (line.variantId === variantId ? { ...line, quantity: String(nextQuantity) } : line)));
    } catch (caught) {
      setError(apiMessage(caught));
    }
  }

  return (
    <aside className="cart-panel panel">
      <h2>Your Cart Summary</h2>
      {error ? <Banner tone="error">{error}</Banner> : null}
      {!signedIn ? (
        <>
          <p className="muted">Sign in to add items and see your cart.</p>
          <Link className="btn block" to="/login" state={{ from: `/shop/${slug}` }}>
            Sign in
          </Link>
        </>
      ) : null}
      {signedIn && (cart?.lines.length ?? 0) === 0 ? <p className="empty">Your cart is empty.</p> : null}
      {signedIn
        ? (cart?.lines ?? []).map((line) => {
            const product = variantProduct(products, line.variantId);
            const variant = product?.variants.find((item) => item.id === line.variantId);
            const image = productImage(product);
            return (
              <div key={line.variantId} className="cart-line">
                {image ? <img src={image} alt="" /> : <span />}
                <div>
                  <strong>{productName(products, line.variantId)}</strong>
                  <div className="muted">{variant ? formatPkr(variant.defaultPriceMinor) : ""}</div>
                  {variant ? (
                    <div className={isOutOfStock(variant.stock) ? "stock-out" : "stock-ok"}>{stockLabel(variant.stock)}</div>
                  ) : null}
                  <div className="qty-box">
                    <button type="button" onClick={() => void changeQuantity(line.variantId, Number(line.quantity) - 1)}>
                      −
                    </button>
                    <span>{line.quantity}</span>
                    <button type="button" onClick={() => void changeQuantity(line.variantId, Number(line.quantity) + 1)}>
                      +
                    </button>
                  </div>
                </div>
                <button
                  className="qty-box"
                  type="button"
                  aria-label={`Remove ${productName(products, line.variantId)}`}
                  onClick={() => void changeQuantity(line.variantId, 0)}
                >
                  ×
                </button>
              </div>
            );
          })
        : null}
      {signedIn ? (
        <>
          <div className="cart-total">
            <span>Total Amount</span>
            <span className="price">{formatPkr(cartTotalMinor(cart, products))}</span>
          </div>
          <Button
            className="block"
            type="button"
            disabled={(cart?.lines.length ?? 0) === 0}
            onClick={() => navigate(`/shop/${slug}/checkout`)}
          >
            Proceed to Checkout →
          </Button>
        </>
      ) : null}
    </aside>
  );
}

export function DirectoryPage() {
  const navigate = useNavigate();
  const { openShop } = useShop();
  const [params] = useSearchParams();
  const search = params.get("q")?.trim() ?? "";
  const shops = useQuery({
    queryKey: ["shops", search],
    queryFn: () =>
      apiGetPage<PublicShopListItem[]>("/public/shops", {
        page: "1",
        limit: "20",
        ...(search ? { q: search } : {}),
      }),
  });
  const onlyShop = onlyAvailableShop(shops.data?.data ?? [], shops.data?.meta.total, search);
  const onlyShopSlug = onlyShop?.slug;
  const [openError, setOpenError] = useState<string | null>(null);

  useEffect(() => {
    if (!onlyShopSlug) return;
    let cancelled = false;
    setOpenError(null);
    void openShop(onlyShopSlug)
      .then(() => {
        if (!cancelled) navigate(`/shop/${onlyShopSlug}`, { replace: true });
      })
      .catch((error: unknown) => {
        if (!cancelled) setOpenError(apiMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [navigate, onlyShopSlug, openShop]);

  if (shops.isLoading || (onlyShopSlug && !openError)) {
    return (
      <section>
        <p className="muted">Opening shop…</p>
      </section>
    );
  }

  if (openError) {
    return (
      <section>
        <p className="muted">{openError}</p>
      </section>
    );
  }

  return (
    <section>
      <div className="hero">
        <div>
          <h1>
            Your Favorite Products
            <br />
            <span>Delivered to Your Door</span>
          </h1>
          <p className="muted">Choose a shop, browse the catalogue, and place your order.</p>
        </div>
        <img src="/images/hero-grocery.jpg" alt="Grocery basket with fresh food" />
      </div>
      <div className="section-head">
        <h2>Shops</h2>
        <p className="muted">Choose a shop to see its menu.</p>
      </div>
      <QueryState
        loading={shops.isLoading}
        error={shops.error ? apiMessage(shops.error) : null}
        empty={(shops.data?.data ?? []).length === 0}
        emptyText="No shops found."
      >
        <div className="grid grid-2">
          {(shops.data?.data ?? []).map((shop) => (
            <button
              key={shop.id}
              className="shop-card"
              type="button"
              onClick={async () => {
                await openShop(shop.slug);
                navigate(`/shop/${shop.slug}`);
              }}
            >
              <strong>{shop.name}</strong>
              {shop.branches[0]?.address ? <span className="muted">{shop.branches[0].address}</span> : null}
              <span className="price">Open shop →</span>
            </button>
          ))}
        </div>
      </QueryState>
    </section>
  );
}

export function ShopPage() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const { shop, categories, products, cart, openShop, saveCart } = useShop();
  const toast = useToast();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const search = params.get("q")?.trim() ?? "";
  const ready = shop?.slug === slug;

  const load = useQuery({
    queryKey: ["open-shop", slug],
    enabled: Boolean(slug) && !ready,
    queryFn: async () => {
      await openShop(slug);
      return slug;
    },
  });

  const visible = useMemo(() => {
    const needle = search.toLowerCase();
    return products.filter((product) => {
      if (categoryId && product.categoryId !== categoryId) return false;
      if (!needle) return true;
      const skuMatch = product.variants.some((variant) => variant.sku.toLowerCase().includes(needle));
      return product.name.toLowerCase().includes(needle) || skuMatch;
    });
  }, [products, categoryId, search]);

  async function addToCart(product: PublicProduct) {
    const variant = product.variants[0];
    if (!variant) return;
    if (!getAccessToken()) {
      navigate("/login", { state: { from: `/shop/${slug}` } });
      return;
    }
    setBusyId(product.id);
    setError(null);
    try {
      const current = cart?.lines ?? [];
      const existing = current.find((line) => line.variantId === variant.id);
      const nextLines = existing
        ? current.map((line) =>
            line.variantId === variant.id ? { ...line, quantity: String(Number(line.quantity) + 1) } : line,
          )
        : [...current, { variantId: variant.id, quantity: "1", unitId: null }];
      await saveCart(nextLines);
      toast.success(`${product.name} added to cart.`);
    } catch (caught) {
      setError(apiMessage(caught));
    } finally {
      setBusyId(null);
    }
  }

  if (!ready) {
    return <QueryState loading={load.isLoading} error={load.error ? apiMessage(load.error) : null}>{null}</QueryState>;
  }

  return (
    <section>
      <div className="hero">
        <div>
          <h1>
            {shop.name}
            <br />
            <span>Fresh items for your home</span>
          </h1>
          <p className="muted">Shop online, add items to the cart, and choose pickup or delivery at checkout.</p>
          <Button type="button" onClick={() => document.getElementById("popular-products")?.scrollIntoView({ behavior: "smooth" })}>
            Start Shopping →
          </Button>
        </div>
        <div className="hero-points">
          <img src="/images/hero-grocery.jpg" alt="" />
          <div className="hero-point">
            <strong>{shop.delivery.deliveryEnabled ? "Home delivery" : "Pickup"}</strong>
            <div className="muted">
              {shop.delivery.deliveryEnabled
                ? `Fee ${formatPkr(shop.delivery.feeMinor)}`
                : "Collect from the shop"}
            </div>
          </div>
        </div>
      </div>

      <div className="section-head">
        <h2>Shop by Category</h2>
      </div>
      <div className="category-row">
        <button className={`category-tile ${!categoryId ? "active" : ""}`} type="button" onClick={() => setCategoryId(null)}>
          <span className="category-fallback">All</span>
          All items
        </button>
        {categories.map((category) => {
          const image = productImage(products.find((product) => product.categoryId === category.id));
          return (
            <button
              key={category.id}
              className={`category-tile ${categoryId === category.id ? "active" : ""}`}
              type="button"
              onClick={() => setCategoryId(category.id)}
            >
              {image ? <img src={image} alt="" /> : <span className="category-fallback">{category.name.slice(0, 1)}</span>}
              {category.name}
            </button>
          );
        })}
      </div>

      {error ? <Banner tone="error">{error}</Banner> : null}
      <div className="shop-layout">
        <div>
          <div className="section-head" id="popular-products">
            <h2>Popular Products</h2>
          </div>
          {visible.length === 0 ? <p className="empty">This shop has no items in this category.</p> : null}
          <div className="product-grid">
            {visible.map((product) => {
              const variant = product.variants[0];
              const image = productImage(product);
              const outOfStock = isOutOfStock(variant?.stock);
              return (
                <article key={product.id} className="product-card">
                  <Link to={`/shop/${shop.slug}/products/${product.id}`}>
                    {image ? <img src={image} alt={product.name} /> : <div className="category-fallback">{product.name.slice(0, 1)}</div>}
                    <strong>{product.name}</strong>
                  </Link>
                  {variant ? (
                    <>
                      <span className="price">{formatPkr(variant.defaultPriceMinor)}</span>
                      <span className={outOfStock ? "stock-out" : "stock-ok"}>{stockLabel(variant.stock)}</span>
                    </>
                  ) : null}
                  <Button
                    type="button"
                    disabled={!variant || outOfStock || busyId === product.id}
                    onClick={() => void addToCart(product)}
                  >
                    {outOfStock ? "Out of stock" : busyId === product.id ? "Adding..." : "Add to Cart"}
                  </Button>
                </article>
              );
            })}
          </div>
        </div>
        <CartSummary slug={shop.slug} />
      </div>
    </section>
  );
}

export function ShopInfoPage() {
  const { slug = "" } = useParams();
  const { shop, branchId, setBranchId, openShop } = useShop();
  const ready = shop?.slug === slug;
  const load = useQuery({
    queryKey: ["open-shop", slug],
    enabled: Boolean(slug) && !ready,
    queryFn: async () => {
      await openShop(slug);
      return slug;
    },
  });

  if (!ready) {
    return <QueryState loading={load.isLoading} error={load.error ? apiMessage(load.error) : null}>{null}</QueryState>;
  }

  const branch = shop.branches.find((item) => item.id === branchId) ?? shop.branches[0];

  return (
    <section className="panel">
      <h1 className="page-title">{shop.name}</h1>
      <p className="muted">
        {shop.delivery.pickupEnabled ? "Pickup" : ""}
        {shop.delivery.pickupEnabled && shop.delivery.deliveryEnabled ? " · " : ""}
        {shop.delivery.deliveryEnabled ? "Delivery" : ""}
      </p>
      {shop.delivery.deliveryEnabled ? (
        <p className="muted">
          Delivery fee {formatPkr(shop.delivery.feeMinor)}
          {shop.delivery.freeAboveMinor != null ? ` · Free above ${formatPkr(shop.delivery.freeAboveMinor)}` : ""}
        </p>
      ) : null}
      <Field label="Branch">
        <Select value={branchId ?? ""} onChange={(event) => setBranchId(event.target.value)}>
          {shop.branches.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </Select>
      </Field>
      {branch?.address ? <p>Address: {branch.address}</p> : <p className="muted">No branch address is listed.</p>}
    </section>
  );
}

export function ProductPage() {
  const { slug = "", productId = "" } = useParams();
  const navigate = useNavigate();
  const { shop, products, cart, openShop, saveCart } = useShop();
  const toast = useToast();
  const [quantity, setQuantity] = useState("1");
  const [variantId, setVariantId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = shop?.slug === slug;
  const load = useQuery({
    queryKey: ["open-shop", slug],
    enabled: Boolean(slug) && !ready,
    queryFn: async () => {
      await openShop(slug);
      return slug;
    },
  });
  const product = products.find((item) => item.id === productId) ?? null;
  const selectedVariantId = variantId || product?.variants[0]?.id || "";
  const selectedVariant = product?.variants.find((variant) => variant.id === selectedVariantId);
  const selectedOutOfStock = isOutOfStock(selectedVariant?.stock);
  const image = productImage(product ?? undefined);

  if (!ready) {
    return <QueryState loading={load.isLoading} error={load.error ? apiMessage(load.error) : null}>{null}</QueryState>;
  }
  if (!product) return <Banner tone="error">Product unavailable. Go back to the shop catalogue.</Banner>;

  return (
    <section className="shop-layout">
      <div className="panel">
        <h1 className="page-title">{product.name}</h1>
        <p className="muted">{product.description ?? "No description"}</p>
        {image ? <img className="product-hero-image" src={image} alt={product.name} /> : null}
        <Field label="Variant">
          <Select value={selectedVariantId} onChange={(event) => setVariantId(event.target.value)}>
            {product.variants.map((variant) => (
              <option key={variant.id} value={variant.id}>
                {variant.sku} · {formatPkr(variant.defaultPriceMinor)} · {stockLabel(variant.stock)}
              </option>
            ))}
          </Select>
        </Field>
        {selectedVariant ? (
          <p className={selectedOutOfStock ? "stock-out" : "stock-ok"}>{stockLabel(selectedVariant.stock)}</p>
        ) : null}
        <Field label="Quantity">
          <Input value={quantity} onChange={(event) => setQuantity(event.target.value)} />
        </Field>
        {error ? <Banner tone="error">{error}</Banner> : null}
        <Button
          type="button"
          disabled={busy || !selectedVariantId || selectedOutOfStock}
          onClick={async () => {
            if (!getAccessToken()) {
              navigate("/login", { state: { from: `/shop/${slug}/products/${productId}` } });
              return;
            }
            setBusy(true);
            setError(null);
            try {
              const current = cart?.lines ?? [];
              const existing = current.find((line) => line.variantId === selectedVariantId);
              const nextLines = existing
                ? current.map((line) =>
                    line.variantId === selectedVariantId
                      ? { ...line, quantity: String(Number(line.quantity) + Number(quantity)) }
                      : line,
                  )
                : [...current, { variantId: selectedVariantId, quantity, unitId: null }];
              await saveCart(nextLines);
              toast.success(`${product.name} added to cart.`);
              navigate(`/shop/${slug}/cart`);
            } catch (caught) {
              setError(apiMessage(caught));
            } finally {
              setBusy(false);
            }
          }}
        >
          {selectedOutOfStock ? "Out of stock" : busy ? "Adding..." : "Add to cart"}
        </Button>
      </div>
      <CartSummary slug={slug} />
    </section>
  );
}

export function CartPage() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { shop, cart, products, openShop, saveCart } = useShop();
  const toast = useToast();
  const [error, setError] = useState<string | null>(null);
  const ready = shop?.slug === slug;
  const load = useQuery({
    queryKey: ["open-shop", slug],
    enabled: Boolean(slug) && !ready,
    queryFn: async () => {
      await openShop(slug);
      return slug;
    },
  });

  if (!ready) {
    return <QueryState loading={load.isLoading} error={load.error ? apiMessage(load.error) : null}>{null}</QueryState>;
  }

  return (
    <section className="shop-layout">
      <div className="panel">
        <h1 className="page-title">Cart</h1>
        {error ? <Banner tone="error">{error}</Banner> : null}
        {(cart?.lines ?? []).map((line) => {
          const product = variantProduct(products, line.variantId);
          const variant = product?.variants.find((item) => item.id === line.variantId);
          const image = productImage(product);
          return (
            <div key={line.variantId} className="cart-line" style={{ gridTemplateColumns: "64px 1fr auto" }}>
              {image ? <img src={image} alt="" /> : <span />}
              <div>
                <strong>{productName(products, line.variantId)}</strong>
                {variant ? (
                  <div className={isOutOfStock(variant.stock) ? "stock-out" : "stock-ok"}>{stockLabel(variant.stock)}</div>
                ) : null}
                <Field label="Quantity">
                  <Input
                    defaultValue={line.quantity}
                    onBlur={async (event) => {
                      const quantity = event.target.value.trim();
                      if (!quantity || quantity === line.quantity) return;
                      try {
                        await saveCart(
                          (cart?.lines ?? []).map((item) => (item.variantId === line.variantId ? { ...item, quantity } : item)),
                        );
                        toast.success("Cart updated.");
                      } catch (caught) {
                        setError(apiMessage(caught));
                      }
                    }}
                  />
                </Field>
              </div>
              <Button
                className="secondary"
                type="button"
                onClick={async () => {
                  try {
                    await saveCart((cart?.lines ?? []).filter((item) => item.variantId !== line.variantId));
                    toast.success("Item removed from cart.");
                  } catch (caught) {
                    setError(apiMessage(caught));
                  }
                }}
              >
                Remove
              </Button>
            </div>
          );
        })}
        {(cart?.lines.length ?? 0) === 0 ? <p className="empty">Add items from this shop first.</p> : null}
        <div className="row">
          <Button type="button" disabled={(cart?.lines.length ?? 0) === 0} onClick={() => navigate(`/shop/${slug}/checkout`)}>
            Checkout
          </Button>
          <Button className="secondary" type="button" onClick={() => navigate(`/shop/${slug}`)}>
            Continue shopping
          </Button>
        </div>
      </div>
      <CartSummary slug={slug} />
    </section>
  );
}

export function CheckoutPage() {
  const { slug = "" } = useParams();
  const navigate = useNavigate();
  const { shop, branchId, cart, openShop, clearCartLocal } = useShop();
  const toast = useToast();
  const [fulfilmentType, setFulfilmentType] = useState<"pickup" | "delivery">("pickup");
  const [paymentIntent, setPaymentIntent] = useState<"cod" | "pay_at_shop">("cod");
  const [deliveryAddress, setDeliveryAddress] = useState("");
  const [deliveryContactName, setDeliveryContactName] = useState("");
  const [deliveryContactPhone, setDeliveryContactPhone] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const ready = shop?.slug === slug;
  const load = useQuery({
    queryKey: ["open-shop", slug],
    enabled: Boolean(slug) && !ready,
    queryFn: async () => {
      await openShop(slug);
      return slug;
    },
  });

  if (!ready) {
    return <QueryState loading={load.isLoading} error={load.error ? apiMessage(load.error) : null}>{null}</QueryState>;
  }

  const selectedFulfilment =
    fulfilmentType === "pickup" && !shop.delivery.pickupEnabled ? "delivery" : fulfilmentType;

  return (
    <section className="panel">
      <h1 className="page-title">Checkout</h1>
      <p className="muted">The server prices this order. Totals are confirmed after submit.</p>
      {shop.delivery.deliveryEnabled ? (
        <p className="muted">
          Delivery fee {formatPkr(shop.delivery.feeMinor)}
          {shop.delivery.freeAboveMinor != null ? ` · Free above ${formatPkr(shop.delivery.freeAboveMinor)}` : ""}
        </p>
      ) : null}
      <div className="row" style={{ marginBottom: 12 }}>
        {shop.delivery.pickupEnabled ? (
          <button className={`chip ${selectedFulfilment === "pickup" ? "active" : ""}`} type="button" onClick={() => setFulfilmentType("pickup")}>
            Pickup
          </button>
        ) : null}
        {shop.delivery.deliveryEnabled ? (
          <button className={`chip ${selectedFulfilment === "delivery" ? "active" : ""}`} type="button" onClick={() => setFulfilmentType("delivery")}>
            Delivery
          </button>
        ) : null}
        <button className={`chip ${paymentIntent === "cod" ? "active" : ""}`} type="button" onClick={() => setPaymentIntent("cod")}>
          Cash on delivery / pickup
        </button>
        <button className={`chip ${paymentIntent === "pay_at_shop" ? "active" : ""}`} type="button" onClick={() => setPaymentIntent("pay_at_shop")}>
          Pay at shop
        </button>
        <button className="chip" type="button" disabled>
          JazzCash · Coming soon
        </button>
        <button className="chip" type="button" disabled>
          Easypaisa · Coming soon
        </button>
      </div>
      {selectedFulfilment === "delivery" ? (
        <>
          <Field label="Delivery address">
            <TextArea value={deliveryAddress} onChange={(event) => setDeliveryAddress(event.target.value)} />
          </Field>
          <Field label="Contact name">
            <Input value={deliveryContactName} onChange={(event) => setDeliveryContactName(event.target.value)} />
          </Field>
          <Field label="Contact phone">
            <Input value={deliveryContactPhone} onChange={(event) => setDeliveryContactPhone(event.target.value)} />
          </Field>
        </>
      ) : null}
      <Field label="Note">
        <Input value={note} onChange={(event) => setNote(event.target.value)} />
      </Field>
      {error ? <Banner tone="error">{error}</Banner> : null}
      <Button
        type="button"
        disabled={busy || !branchId || (cart?.lines.length ?? 0) === 0}
        onClick={async () => {
          if (!shop || !branchId) return;
          setBusy(true);
          setError(null);
          try {
            const order = await apiSend<CustomerOrder>("post", "/customer/orders", {
              slug: shop.slug,
              branchId,
              fulfilmentType: selectedFulfilment,
              paymentIntent,
              ...(selectedFulfilment === "delivery" ? { deliveryAddress: deliveryAddress.trim() } : {}),
              ...(selectedFulfilment === "delivery" && deliveryContactName.trim()
                ? { deliveryContactName: deliveryContactName.trim() }
                : {}),
              ...(selectedFulfilment === "delivery" && deliveryContactPhone.trim()
                ? { deliveryContactPhone: deliveryContactPhone.trim() }
                : {}),
              ...(note.trim() ? { note: note.trim() } : {}),
              idempotencyKey: `customer-web-${Date.now()}`,
            });
            clearCartLocal();
            toast.success("Order placed.");
            navigate(`/orders/${order.id}`);
          } catch (caught) {
            setError(apiMessage(caught));
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Placing order..." : "Place order"}
      </Button>
    </section>
  );
}

export function OrdersPage() {
  const orders = useQuery({
    queryKey: ["customer-orders"],
    queryFn: () => apiGet<CustomerOrder[]>("/customer/orders", { limit: "50" }),
  });

  return (
    <section>
      <h1 className="page-title">My orders</h1>
      <QueryState
        loading={orders.isLoading}
        error={orders.error ? apiMessage(orders.error) : null}
        empty={(orders.data ?? []).length === 0}
        emptyText="You have not placed an order yet."
      >
        <div className="grid">
          {(orders.data ?? []).map((order) => (
            <Link key={order.id} className="shop-card" to={`/orders/${order.id}`}>
              <strong>{order.orderNumber}</strong>
              <span className="muted">
                {order.status} · {order.paymentStatus} · {formatPkr(order.totalMinor)}
              </span>
            </Link>
          ))}
        </div>
      </QueryState>
    </section>
  );
}

export function OrderDetailPage() {
  const { orderId = "" } = useParams();
  const order = useQuery({
    queryKey: ["customer-order", orderId],
    enabled: Boolean(orderId),
    queryFn: () => apiGet<CustomerOrder>(`/customer/orders/${orderId}`),
  });

  if (order.isLoading) return <Banner tone="info">Loading order…</Banner>;
  if (order.error || !order.data) return <Banner tone="error">{order.error ? apiMessage(order.error) : "Order not found"}</Banner>;

  const current = order.data;
  const canPay =
    current.paymentStatus !== "paid" && (current.paymentIntent === "jazzcash" || current.paymentIntent === "easypaisa");

  return (
    <section className="panel">
      <h1 className="page-title">{current.orderNumber}</h1>
      <p className="muted">
        {current.status} · {current.paymentStatus} · {current.fulfilmentType} · {formatPkr(current.totalMinor)}
      </p>
      {current.deliveryAddress ? <p>Delivery address: {current.deliveryAddress}</p> : null}
      {current.deliveryContactName ? <p>Contact: {current.deliveryContactName}</p> : null}
      {current.deliveryContactPhone ? <p>Phone: {current.deliveryContactPhone}</p> : null}
      {current.note ? <p>Note: {current.note}</p> : null}
      <p className="muted">
        Subtotal {formatPkr(current.subtotalMinor)} · Tax {formatPkr(current.taxMinor)} · Delivery{" "}
        {formatPkr(current.deliveryFeeMinor)}
      </p>
      {current.expiresAt ? <p className="muted">Reservation expires at {new Date(current.expiresAt).toLocaleString()}</p> : null}
      {current.lines.map((line) => (
        <p key={line.id}>
          {line.name} · {line.sku} × {line.quantity} · fulfilled {line.fulfilledQuantity} · {formatPkr(line.lineTotalMinor)}
        </p>
      ))}
      {(current.statusHistory ?? []).length > 0 ? (
        <>
          <h2>Status history</h2>
          {current.statusHistory.map((entry, index) => (
            <p key={`${entry.to}-${index}`} className="muted">
              {entry.from} → {entry.to}
              {entry.reason ? ` · ${entry.reason}` : ""} · {new Date(entry.createdAt).toLocaleString()}
            </p>
          ))}
        </>
      ) : null}
      {canPay ? <p className="muted">JazzCash and Easypaisa coming soon.</p> : null}
    </section>
  );
}

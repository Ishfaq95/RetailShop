import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, NavLink, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { apiGet, clearTokens, getAccessToken } from "./api/client";
import { formatDuePkr, formatPkr } from "./money";
import { AccountPage, NotificationsPage, ShopAccountPage } from "./pages/AccountPages";
import { LoginPage, RegisterPage } from "./pages/AuthPages";
import {
  CartPage,
  CheckoutPage,
  DirectoryPage,
  OrderDetailPage,
  OrdersPage,
  ProductPage,
  ShopInfoPage,
  ShopPage,
} from "./pages/ShopPages";
import { connectRealtime } from "./realtime";
import { ShopProvider, useShop } from "./shop";
import type { CustomerShopWallet, PublicUser, ShopAccount } from "./types";
import { Banner, Button } from "./ui";

function shopSlugFromPath(pathname: string) {
  const match = pathname.match(/^\/shops?\/([^/]+)/);
  return match?.[1] ?? null;
}

function RequireAuth({ children }: { children: ReactNode }) {
  const location = useLocation();
  if (!getAccessToken()) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  return <>{children}</>;
}

function ShopTabs({ slug }: { slug: string }) {
  const { shop, cart } = useShop();
  const cartCount = shop?.slug === slug ? (cart?.lines.length ?? 0) : 0;
  return (
    <nav className="shop-tabs" aria-label="Shop">
      <NavLink to={`/shop/${slug}`} end>
        Menu
      </NavLink>
      <NavLink to={`/shop/${slug}/cart`}>Cart ({cartCount})</NavLink>
      <NavLink to={`/shop/${slug}/info`}>Info</NavLink>
      <NavLink to={`/shop/${slug}/account`}>Account</NavLink>
    </nav>
  );
}

function HeaderSearch({ shopSlug }: { shopSlug: string | null }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");

  useEffect(() => {
    setQuery(params.get("q") ?? "");
  }, [params]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    const next = query.trim();
    if (shopSlug) {
      navigate(next ? `/shop/${shopSlug}?q=${encodeURIComponent(next)}` : `/shop/${shopSlug}`);
      return;
    }
    navigate(next ? `/?q=${encodeURIComponent(next)}` : "/");
  }

  return (
    <form className="header-search" onSubmit={onSubmit}>
      <input
        className="input"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder={shopSlug ? "Search for products..." : "Search shops by name"}
        aria-label={shopSlug ? "Search products" : "Search shops"}
      />
      <Button type="submit">Search</Button>
    </form>
  );
}

function StoreFooter() {
  const { shop } = useShop();
  return (
    <footer className="footer">
      <div className="footer-grid">
        <div>
          <strong>{shop?.delivery.deliveryEnabled ? "Home delivery" : "Shop pickup"}</strong>
          <p className="muted">
            {shop
              ? shop.delivery.deliveryEnabled
                ? `Delivery fee ${formatPkr(shop.delivery.feeMinor)}${
                    shop.delivery.freeAboveMinor != null ? ` · Free above ${formatPkr(shop.delivery.freeAboveMinor)}` : ""
                  }`
                : "Collect your order from the shop."
              : "Choose a shop to see pickup and delivery options."}
          </p>
        </div>
        <div>
          <strong>Payment options</strong>
          <p className="muted">Cash on delivery and pay at shop. JazzCash and Easypaisa coming soon.</p>
        </div>
        <div>
          <strong>Order reservation</strong>
          <p className="muted">Placed orders stay reserved until the shop fulfils or the reservation expires.</p>
        </div>
        <div>
          <strong>{shop ? shop.name : "Local shops"}</strong>
          <p className="muted">{shop?.branches[0]?.address ?? "Browse shops and order from the catalogue."}</p>
        </div>
      </div>
    </footer>
  );
}

function StoreHeader({
  token,
  userName,
  shopSlug,
  onSignOut,
}: {
  token: string | null;
  userName?: string;
  shopSlug: string | null;
  onSignOut: () => void;
}) {
  const location = useLocation();
  const { shop, cart } = useShop();
  const cartCount = shopSlug && shop?.slug === shopSlug ? (cart?.lines.length ?? 0) : 0;
  const cartTo = shopSlug ? `/shop/${shopSlug}/cart` : "/";
  const account = useQuery({
    queryKey: ["shop-account", shop?.id],
    enabled: Boolean(token && shop?.id && shop.slug === shopSlug),
    queryFn: () => apiGet<ShopAccount>(`/customer/businesses/${shop!.id}/account`),
  });
  const wallets = useQuery({
    queryKey: ["customer-accounts"],
    enabled: Boolean(token),
    queryFn: () => apiGet<CustomerShopWallet[]>("/customer/accounts"),
  });
  const directoryAccount = !shopSlug && (wallets.data?.length ?? 0) === 1 ? wallets.data?.[0] : undefined;
  const walletMinor = account.data?.walletMinor ?? directoryAccount?.walletMinor;
  const dueMinor = account.data?.receivableMinor ?? directoryAccount?.receivableMinor ?? 0;
  const walletTo = shopSlug
    ? `/shop/${shopSlug}/account`
    : directoryAccount
      ? `/shop/${directoryAccount.slug}/account`
      : "/account";

  return (
    <header className="topbar">
      <Link to="/" className="brand">
        <span className="brand-mark">S</span>
        <span>
          Shops
          <small>Shop easy, order online</small>
        </span>
      </Link>
      <HeaderSearch shopSlug={shopSlug} />
      <div className="header-actions">
        {token ? (
          <>
            {typeof walletMinor === "number" ? (
              <Link className="header-wallet" to={walletTo}>
                Wallet {formatPkr(walletMinor)}
              </Link>
            ) : token && (wallets.data?.length ?? 0) > 1 ? (
              <Link className="header-wallet" to="/account">
                Wallets
              </Link>
            ) : null}
            {dueMinor > 0 ? (
              <Link className="header-due" to={walletTo}>
                Amount due {formatDuePkr(dueMinor)}
              </Link>
            ) : null}
            <Link className="header-link" to="/orders">
              Orders
            </Link>
            <Link className="header-link" to="/account">
              {userName ?? "My Account"}
            </Link>
          </>
        ) : (
          <Link className="header-link" to="/login" state={{ from: location.pathname }}>
            My Account
          </Link>
        )}
        <Link className="header-link" to={token ? cartTo : "/login"} state={token ? undefined : { from: cartTo }}>
          My Cart
          {cartCount > 0 ? <span className="cart-badge">{cartCount}</span> : null}
        </Link>
        {token ? (
          <Button className="secondary" type="button" onClick={onSignOut}>
            Sign out
          </Button>
        ) : (
          <Link className="btn" to="/login" state={{ from: location.pathname }}>
            Sign in
          </Link>
        )}
      </div>
    </header>
  );
}

export function App() {
  const client = useQueryClient();
  const location = useLocation();
  const [token, setToken] = useState(() => getAccessToken());
  const [sessionExpired, setSessionExpired] = useState(false);
  const [offline, setOffline] = useState(typeof navigator !== "undefined" ? !navigator.onLine : false);
  const me = useQuery({
    queryKey: ["me"],
    enabled: Boolean(token),
    queryFn: () => apiGet<{ user: PublicUser }>("/auth/me"),
    retry: false,
  });
  const shopSlug = shopSlugFromPath(location.pathname);

  useEffect(() => {
    if (token && me.error) {
      clearTokens();
      setSessionExpired(true);
    }
  }, [token, me.error]);

  useEffect(() => {
    const syncToken = () => setToken(getAccessToken());
    const onExpired = () => {
      syncToken();
      setSessionExpired(true);
    };
    window.addEventListener("retail:customer-session-changed", syncToken);
    window.addEventListener("retail:customer-session-expired", onExpired);
    return () => {
      window.removeEventListener("retail:customer-session-changed", syncToken);
      window.removeEventListener("retail:customer-session-expired", onExpired);
    };
  }, []);

  useEffect(() => {
    const goOffline = () => setOffline(true);
    const goOnline = () => setOffline(false);
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, []);

  useEffect(() => {
    if (!token) return;
    return connectRealtime((keys) => {
      void client.invalidateQueries(keys ? { predicate: (query) => keys.includes(String(query.queryKey[0])) } : undefined);
    });
  }, [client, token]);

  const offlineBanner = offline ? <Banner tone="error">You are offline. Check your connection.</Banner> : null;
  const authOnly = ["/login", "/register", "/forgot", "/reset"].includes(location.pathname);
  const privatePath =
    /^\/(orders|account|notifications)(\/|$)/.test(location.pathname) || /\/(cart|checkout|account)$/.test(location.pathname);
  const signedIn = Boolean(token && me.data && !me.error);

  if (authOnly) {
    return (
      <>
        {offlineBanner}
        <Routes>
          <Route path="/login" element={<LoginPage sessionExpired={sessionExpired} />} />
          <Route path="/register" element={<RegisterPage />} />
          <Route path="/forgot" element={<Navigate to="/login" replace />} />
          <Route path="/reset" element={<Navigate to="/login" replace />} />
        </Routes>
      </>
    );
  }

  if (token && me.isLoading && privatePath) return <>{offlineBanner}<Banner tone="info">Loading session…</Banner></>;
  if (privatePath && token && (me.error || !me.data)) return <>{offlineBanner}<LoginPage sessionExpired /></>;

  return (
    <ShopProvider>
      {offlineBanner}
      <div className="shop-shell">
        <a className="skip-link" href="#main">
          Skip to content
        </a>
        <StoreHeader
          token={signedIn ? token : null}
          {...(signedIn && me.data?.user.name ? { userName: me.data.user.name } : {})}
          shopSlug={shopSlug}
          onSignOut={() => {
            clearTokens();
            client.clear();
            window.location.assign("/");
          }}
        />
        {shopSlug ? <ShopTabs slug={shopSlug} /> : null}
        <main id="main" className="main">
          <Routes>
            <Route path="/" element={<DirectoryPage />} />
            <Route path="/shop/:slug" element={<ShopPage />} />
            <Route path="/shops/:slug" element={<ShopPage />} />
            <Route path="/shop/:slug/products/:productId" element={<ProductPage />} />
            <Route path="/shops/:slug/products/:productId" element={<ProductPage />} />
            <Route path="/shop/:slug/info" element={<ShopInfoPage />} />
            <Route path="/shops/:slug/info" element={<ShopInfoPage />} />
            <Route
              path="/shop/:slug/cart"
              element={
                <RequireAuth>
                  <CartPage />
                </RequireAuth>
              }
            />
            <Route
              path="/shops/:slug/cart"
              element={
                <RequireAuth>
                  <CartPage />
                </RequireAuth>
              }
            />
            <Route
              path="/shop/:slug/checkout"
              element={
                <RequireAuth>
                  <CheckoutPage />
                </RequireAuth>
              }
            />
            <Route
              path="/shops/:slug/checkout"
              element={
                <RequireAuth>
                  <CheckoutPage />
                </RequireAuth>
              }
            />
            <Route
              path="/shop/:slug/account"
              element={
                <RequireAuth>
                  <ShopAccountPage />
                </RequireAuth>
              }
            />
            <Route
              path="/shops/:slug/account"
              element={
                <RequireAuth>
                  <ShopAccountPage />
                </RequireAuth>
              }
            />
            <Route
              path="/orders"
              element={
                <RequireAuth>
                  <OrdersPage />
                </RequireAuth>
              }
            />
            <Route
              path="/orders/:orderId"
              element={
                <RequireAuth>
                  <OrderDetailPage />
                </RequireAuth>
              }
            />
            <Route
              path="/account"
              element={
                <RequireAuth>
                  {me.data ? <AccountPage user={me.data.user} /> : <Banner tone="info">Loading session…</Banner>}
                </RequireAuth>
              }
            />
            <Route
              path="/notifications"
              element={
                <RequireAuth>
                  <NotificationsPage />
                </RequireAuth>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
        <StoreFooter />
      </div>
    </ShopProvider>
  );
}

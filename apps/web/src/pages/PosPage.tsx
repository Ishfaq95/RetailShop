import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiGet, apiGetPage, apiMessage, apiSend } from "../api/client";
import { ReceiptPrint, type SaleReceipt } from "../components/ReceiptPrint";
import { Banner, Button, Field, Input, QueryState, Select } from "../components/ui";
import { queryError, useBranches } from "../hooks";
import { formatPkr, rupeesToMinor } from "../lib/money";
import type { Access, Business } from "../types";

type Category = { id: string; name: string; active: boolean };
type Product = {
  id: string;
  name: string;
  categoryId: string | null;
  images?: Array<{ fileId: string; url: string }>;
  variants: Array<{ id: string; sku: string; defaultPriceMinor: number }>;
};
type Customer = { id: string; name: string };
type CartLine = { variantId: string; name: string; sku: string; image: string | null; quantity: number; priceMinor: number };
type Sale = {
  id: string;
  receiptNumber: string;
  status: string;
  paymentStatus: string;
  totalMinor: number;
  createdAt?: string | null;
  customerId?: string | null;
  receipt?: SaleReceipt;
};
type Dashboard = {
  cards: Array<{ key: string; label: string; value: number; unit: "count" | "minor" }>;
};

function taxMinorFromRate(taxableMinor: number, taxRateBps: number) {
  return Math.round((taxableMinor * taxRateBps) / 10000);
}

function productImage(product: Product) {
  return product.images?.[0]?.url ?? null;
}

export function PosPage({ access, business }: { access: Access; business: Business | null }) {
  const client = useQueryClient();
  const branches = useBranches(true);
  const searchRef = useRef<HTMLInputElement>(null);
  const saleRef = useRef<HTMLElement>(null);
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const products = useQuery({
    queryKey: ["products", "pos", search],
    queryFn: () => apiGet<Product[]>("/products", { limit: "100", ...(search.trim() ? { q: search.trim() } : {}) }),
  });
  const categories = useQuery({
    queryKey: ["categories"],
    queryFn: () => apiGet<Category[]>("/categories"),
  });
  const customers = useQuery({
    queryKey: ["customers"],
    queryFn: () => apiGet<Customer[]>("/customers", { limit: "100" }),
    retry: false,
    enabled: access.permissions.includes("customers.read"),
  });
  const dashboard = useQuery({
    queryKey: ["dashboard"],
    queryFn: () => apiGet<Dashboard>("/dashboard"),
  });
  const recentSales = useQuery({
    queryKey: ["sales", "pos-recent"],
    enabled: access.permissions.includes("sales.read"),
    queryFn: () => apiGetPage<Sale[]>("/sales", { page: "1", limit: "5" }),
  });
  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [cash, setCash] = useState("");
  const [bank, setBank] = useState("");
  const [cashTouched, setCashTouched] = useState(false);
  const [showPayOptions, setShowPayOptions] = useState(false);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const taxRateBps = business?.settings.taxRateBps ?? 0;

  useEffect(() => {
    if (branchId || (branches.data ?? []).length === 0) return;
    const allowed = (branches.data ?? []).filter((branch) => access.allowedBranchIds.includes(branch.id) || access.allowedBranchIds.length === 0);
    const first = allowed[0] ?? branches.data?.[0];
    if (first) setBranchId(first.id);
  }, [access.allowedBranchIds, branchId, branches.data]);

  const visible = useMemo(() => {
    return (products.data ?? [])
      .filter((product) => !categoryId || product.categoryId === categoryId)
      .flatMap((product) =>
        product.variants
          .filter((variant) => `${product.name} ${variant.sku}`.toLowerCase().includes(search.toLowerCase()))
          .map((variant) => ({
            ...variant,
            name: product.variants.length > 1 ? `${product.name} · ${variant.sku}` : product.name,
            image: productImage(product),
          })),
      );
  }, [categoryId, products.data, search]);

  const subtotalMinor = cart.reduce((sum, line) => sum + Math.round(line.quantity * line.priceMinor), 0);
  const taxMinor = cart.reduce((sum, line) => sum + taxMinorFromRate(Math.round(line.quantity * line.priceMinor), taxRateBps), 0);
  const totalMinor = subtotalMinor + taxMinor;

  useEffect(() => {
    if (!cashTouched) setCash(totalMinor > 0 ? (totalMinor / 100).toFixed(2) : "");
  }, [cashTouched, totalMinor]);

  function addItem(item: { id: string; name: string; sku: string; image: string | null; defaultPriceMinor: number }) {
    setReceipt(null);
    setCart((current) => {
      const existing = current.find((line) => line.variantId === item.id);
      if (existing) {
        return current.map((line) => (line.variantId === item.id ? { ...line, quantity: line.quantity + 1 } : line));
      }
      return [...current, { variantId: item.id, name: item.name, sku: item.sku, image: item.image, quantity: 1, priceMinor: item.defaultPriceMinor }];
    });
  }

  function changeQuantity(variantId: string, nextQuantity: number) {
    setCart((current) =>
      nextQuantity <= 0 ? current.filter((line) => line.variantId !== variantId) : current.map((line) => (line.variantId === variantId ? { ...line, quantity: nextQuantity } : line)),
    );
  }

  async function completeSale() {
    if (!branchId || cart.length === 0 || busy) return;
    setError(null);
    setBusy(true);
    try {
      const cashMinor = rupeesToMinor(cash);
      const bankMinor = rupeesToMinor(bank);
      const payments = [
        ...(cashMinor > 0 ? [{ method: "cash" as const, amountMinor: cashMinor }] : []),
        ...(bankMinor > 0 ? [{ method: "bank" as const, amountMinor: bankMinor }] : []),
      ];
      const sale = await apiSend<Sale>("post", "/pos/sales", {
        branchId,
        customerId: customerId || null,
        lines: cart.map((line) => ({ variantId: line.variantId, quantity: String(line.quantity) })),
        payments,
      });
      setReceipt(sale.receipt ? sale : await apiGet<Sale>(`/sales/${sale.id}`));
      setCart([]);
      setBank("");
      setCashTouched(false);
      await client.invalidateQueries({ queryKey: ["sales"] });
      await client.invalidateQueries({ queryKey: ["dashboard"] });
    } catch (err) {
      setError(apiMessage(err));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "F3") {
        event.preventDefault();
        searchRef.current?.focus();
      }
      if (event.key === "F2") {
        event.preventDefault();
        saleRef.current?.focus();
      }
      if (event.key === "F5") {
        event.preventDefault();
        void completeSale();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const cards = dashboard.data?.cards ?? [];
  const receiptCustomer = customers.data?.find((customer) => customer.id === receipt?.customerId)?.name;

  return (
    <>
      {receipt?.receipt ? <ReceiptPrint receipt={receipt.receipt} customerName={receiptCustomer} /> : null}
    <section className="pos-page">
      <div className="pos-layout">
        <div className="pos-catalog">
          <div className="pos-toolbar">
            <label className="pos-search">
              <span className="sr-only">Search products</span>
              <Input
                ref={searchRef}
                value={search}
                placeholder="Search products... (F3)"
                onChange={(event) => {
                  setSearch(event.target.value);
                  setCategoryId("");
                }}
              />
            </label>
            <Field label="Branch">
              <Select value={branchId} onChange={(event) => setBranchId(event.target.value)}>
                <option value="">Select branch</option>
                {(branches.data ?? []).map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.name}
                  </option>
                ))}
              </Select>
            </Field>
            {access.permissions.includes("customers.read") ? (
              <Field label="Customer">
                <Select value={customerId} onChange={(event) => setCustomerId(event.target.value)}>
                  <option value="">Walk-in</option>
                  {(customers.data ?? []).map((customer) => (
                    <option key={customer.id} value={customer.id}>
                      {customer.name}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
          </div>
          <div className="category-row" role="tablist" aria-label="Product categories">
            <button type="button" className={`category-chip ${categoryId === "" ? "active" : ""}`} onClick={() => setCategoryId("")}>
              All
            </button>
            {(categories.data ?? [])
              .filter((category) => category.active)
              .map((category) => (
                <button
                  key={category.id}
                  type="button"
                  className={`category-chip ${categoryId === category.id ? "active" : ""}`}
                  onClick={() => setCategoryId(category.id)}
                >
                  {category.name}
                </button>
              ))}
          </div>
          {error ? <Banner tone="error">{error}</Banner> : null}
          <QueryState loading={products.isLoading} error={queryError(products.error)} empty={visible.length === 0}>
            <div className="product-grid">
              {visible.map((variant) => (
                <article className="product-card" key={variant.id}>
                  {variant.image ? <img src={variant.image} alt="" /> : <div className="product-fallback">{variant.name.slice(0, 1)}</div>}
                  <h2>{variant.name}</h2>
                  <p className="price">{formatPkr(variant.defaultPriceMinor)}</p>
                  <Button type="button" onClick={() => addItem(variant)}>
                    Add
                  </Button>
                </article>
              ))}
            </div>
          </QueryState>
        </div>
        <aside className="sale-panel" ref={saleRef} tabIndex={-1}>
          <div className="sale-head">
            <h2>Current Sale (F2)</h2>
            <button type="button" className="icon-btn" onClick={() => setCart([])} disabled={cart.length === 0} aria-label="Clear sale">
              Clear
            </button>
          </div>
          {cart.length === 0 ? <p className="empty">Add products to start a sale.</p> : null}
          {cart.map((line) => (
            <div className="sale-line" key={line.variantId}>
              {line.image ? <img src={line.image} alt="" /> : <span className="product-fallback small">{line.name.slice(0, 1)}</span>}
              <div>
                <strong>{line.name}</strong>
                <div className="muted">{formatPkr(line.priceMinor)}</div>
                <div className="qty-box">
                  <button type="button" onClick={() => changeQuantity(line.variantId, line.quantity - 1)}>
                    −
                  </button>
                  <span>{line.quantity}</span>
                  <button type="button" onClick={() => changeQuantity(line.variantId, line.quantity + 1)}>
                    +
                  </button>
                </div>
              </div>
              <button type="button" className="icon-btn" onClick={() => changeQuantity(line.variantId, 0)} aria-label={`Remove ${line.name}`}>
                Remove
              </button>
            </div>
          ))}
          <dl className="sale-totals">
            <div>
              <dt>Subtotal</dt>
              <dd>{formatPkr(subtotalMinor)}</dd>
            </div>
            <div>
              <dt>Tax{taxRateBps > 0 ? ` (${(taxRateBps / 100).toFixed(taxRateBps % 100 === 0 ? 0 : 2)}%)` : ""}</dt>
              <dd>{formatPkr(taxMinor)}</dd>
            </div>
            <div className="sale-total">
              <dt>Total</dt>
              <dd>{formatPkr(totalMinor)}</dd>
            </div>
          </dl>
          <p className="muted">The server confirms the final price when the sale is saved.</p>
          <button type="button" className="linkish" onClick={() => setShowPayOptions((open) => !open)}>
            {showPayOptions ? "Hide payment options" : "Split or change payment"}
          </button>
          {showPayOptions ? (
            <div className="pay-options">
              <Field label="Cash PKR">
                <Input
                  value={cash}
                  onChange={(event) => {
                    setCashTouched(true);
                    setCash(event.target.value);
                  }}
                />
              </Field>
              <Field label="Bank PKR">
                <Input value={bank} onChange={(event) => setBank(event.target.value)} />
              </Field>
            </div>
          ) : null}
          <Button className="checkout-btn" type="button" disabled={!branchId || cart.length === 0 || busy} onClick={() => void completeSale()}>
            {busy ? "Saving sale..." : "Checkout (F5)"}
          </Button>
          {receipt ? (
            <Banner tone="success">
              Receipt {receipt.receiptNumber} · {formatPkr(receipt.totalMinor)}
              <Button className="secondary" type="button" onClick={() => window.print()}>
                Reprint
              </Button>
            </Banner>
          ) : null}
        </aside>
      </div>
      <div className="pos-footer">
        {cards.slice(0, 3).map((card, index) => (
          <article className={`stat-card tone-${index % 3}`} key={card.key}>
            <span>{card.label}</span>
            <strong>{card.unit === "minor" ? formatPkr(card.value) : card.value}</strong>
          </article>
        ))}
        {access.permissions.includes("sales.read") ? (
          <section className="recent-sales">
            <div className="recent-head">
              <h2>Recent sales</h2>
              <Link to="/sales">View all</Link>
            </div>
            {(recentSales.data?.data ?? []).length === 0 ? <p className="empty">No sales yet.</p> : null}
            <table>
              <thead>
                <tr>
                  <th>Receipt</th>
                  <th>Total</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {(recentSales.data?.data ?? []).map((sale) => (
                  <tr key={sale.id}>
                    <td>{sale.receiptNumber}</td>
                    <td>{formatPkr(sale.totalMinor)}</td>
                    <td>
                      <span className={`status-tag ${sale.status === "completed" ? "ok" : "wait"}`}>{sale.paymentStatus}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ) : null}
      </div>
    </section>
    </>
  );
}

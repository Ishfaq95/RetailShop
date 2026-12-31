import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { apiGet, apiGetPage, apiMessage, apiSend } from "../api/client";
import { ReceiptPrint, type SaleReceipt } from "../components/ReceiptPrint";
import { useToast } from "../components/toast";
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
type Customer = { id: string; name: string; walletMinor?: number };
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
  const toast = useToast();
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
  const [payFromWallet, setPayFromWallet] = useState(false);
  const [walletAmount, setWalletAmount] = useState("");
  const [walletAmountTouched, setWalletAmountTouched] = useState(false);
  const [addRemainingToWallet, setAddRemainingToWallet] = useState(false);
  const [customerQuery, setCustomerQuery] = useState("");
  const [customerMenuOpen, setCustomerMenuOpen] = useState(false);
  const [showNewCustomer, setShowNewCustomer] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [addedCustomer, setAddedCustomer] = useState<Customer | null>(null);
  const [showPayOptions, setShowPayOptions] = useState(false);
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [walletLeftMinor, setWalletLeftMinor] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [savingCustomer, setSavingCustomer] = useState(false);
  const wallet = useQuery({
    queryKey: ["wallet", customerId],
    enabled: Boolean(customerId) && access.permissions.includes("wallet.read"),
    queryFn: () => apiGet<{ walletMinor: number }>(`/customers/${customerId}/wallet`),
  });
  const taxRateBps = business?.settings.taxRateBps ?? 0;

  useEffect(() => {
    if (branchId || (branches.data ?? []).length === 0) return;
    const allowed = (branches.data ?? []).filter((branch) => access.allowedBranchIds.includes(branch.id) || access.allowedBranchIds.length === 0);
    const first = allowed[0] ?? branches.data?.[0];
    if (first) setBranchId(first.id);
  }, [access.allowedBranchIds, branchId, branches.data]);

  const customerChoices = useMemo(() => {
    const list = customers.data ?? [];
    const withAdded = addedCustomer && !list.some((customer) => customer.id === addedCustomer.id) ? [...list, addedCustomer] : list;
    const query = customerQuery.trim().toLowerCase();
    return query ? withAdded.filter((customer) => customer.name.toLowerCase().includes(query)) : withAdded;
  }, [addedCustomer, customerQuery, customers.data]);
  const selectedCustomer = (customers.data ?? []).find((customer) => customer.id === customerId) ?? (addedCustomer?.id === customerId ? addedCustomer : undefined);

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
  const walletBalanceMinor = wallet.data?.walletMinor ?? 0;
  const bankMinor = rupeesToMinor(bank);
  const maxWalletPayMinor = Math.min(walletBalanceMinor, totalMinor);
  const requestedWalletMinor = rupeesToMinor(walletAmount);
  const walletPayMinor = payFromWallet && customerId ? Math.min(Math.max(requestedWalletMinor, 0), maxWalletPayMinor) : 0;
  const dueAfterWalletMinor = Math.max(0, totalMinor - walletPayMinor);
  const dueAfterBankMinor = Math.max(0, dueAfterWalletMinor - bankMinor);
  const receivedMinor = rupeesToMinor(cash);
  const cashAppliedMinor = Math.min(Math.max(receivedMinor, 0), dueAfterBankMinor);
  const remainingCashMinor = Math.max(0, receivedMinor - cashAppliedMinor);
  const shortfallMinor = Math.max(0, dueAfterBankMinor - cashAppliedMinor);
  const walletAfterMinor = walletBalanceMinor - walletPayMinor + (addRemainingToWallet ? remainingCashMinor : 0);

  useEffect(() => {
    if (!cashTouched) setCash(dueAfterBankMinor > 0 ? (dueAfterBankMinor / 100).toFixed(2) : "");
  }, [cashTouched, dueAfterBankMinor]);

  useEffect(() => {
    if (payFromWallet && !walletAmountTouched) {
      setWalletAmount(maxWalletPayMinor > 0 ? (maxWalletPayMinor / 100).toFixed(2) : "");
    }
  }, [maxWalletPayMinor, payFromWallet, walletAmountTouched]);

  useEffect(() => {
    setPayFromWallet(false);
    setWalletAmount("");
    setWalletAmountTouched(false);
    setAddRemainingToWallet(false);
    setWalletLeftMinor(null);
  }, [customerId]);

  function addItem(item: { id: string; name: string; sku: string; image: string | null; defaultPriceMinor: number }) {
    setReceipt(null);
    setWalletLeftMinor(null);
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

  async function addCustomer(event: { preventDefault: () => void }) {
    event.preventDefault();
    const name = newCustomerName.trim();
    const phone = newCustomerPhone.trim();
    if (name.length < 2) {
      setError("Enter the customer name.");
      return;
    }
    if (phone && phone.length < 7) {
      setError("Phone must be at least 7 digits.");
      return;
    }
    setError(null);
    setSavingCustomer(true);
    try {
      const created = await apiSend<{ id: string; name: string }>("post", "/customers", {
        name,
        ...(phone ? { phone } : {}),
      });
      setAddedCustomer({ id: created.id, name: created.name });
      setCustomerId(created.id);
      setCustomerQuery("");
      setCustomerMenuOpen(false);
      setNewCustomerName("");
      setNewCustomerPhone("");
      setShowNewCustomer(false);
      toast.success(`${created.name} added and selected.`);
      await client.invalidateQueries({ queryKey: ["customers"] });
    } catch (err) {
      setError(apiMessage(err));
    } finally {
      setSavingCustomer(false);
    }
  }

  async function completeSale() {
    if (!branchId || cart.length === 0 || busy) return;
    setError(null);
    if (payFromWallet && !customerId) {
      setError("Select a customer to pay from the wallet.");
      return;
    }
    if (payFromWallet && requestedWalletMinor <= 0) {
      setError("Enter the wallet amount to use.");
      return;
    }
    if (payFromWallet && requestedWalletMinor > walletBalanceMinor) {
      setError("Wallet amount is more than the wallet balance.");
      return;
    }
    if (payFromWallet && requestedWalletMinor > totalMinor) {
      setError("Wallet amount is more than the sale total.");
      return;
    }
    if (bankMinor > dueAfterWalletMinor) {
      setError("Bank amount is more than the amount still due.");
      return;
    }
    if (shortfallMinor > 0 && !customerId) {
      setError("Select or add a customer for the unpaid amount, or enter enough cash.");
      return;
    }
    if (remainingCashMinor > 0 && addRemainingToWallet && !customerId) {
      setError("Select or add a customer before saving the remaining cash in the wallet.");
      return;
    }
    if (remainingCashMinor > 0 && addRemainingToWallet && !access.permissions.includes("wallet.topup")) {
      setError("You do not have permission to add the remaining cash to the wallet.");
      return;
    }
    setBusy(true);
    try {
      const payments = [
        ...(walletPayMinor > 0 ? [{ method: "wallet" as const, amountMinor: walletPayMinor }] : []),
        ...(cashAppliedMinor > 0 ? [{ method: "cash" as const, amountMinor: cashAppliedMinor }] : []),
        ...(bankMinor > 0 ? [{ method: "bank" as const, amountMinor: bankMinor }] : []),
      ];
      const sale = await apiSend<Sale>("post", "/pos/sales", {
        branchId,
        customerId: customerId || null,
        lines: cart.map((line) => ({ variantId: line.variantId, quantity: String(line.quantity) })),
        payments,
      });
      let nextWalletMinor = walletBalanceMinor - walletPayMinor;
      if (remainingCashMinor > 0 && addRemainingToWallet && customerId) {
        try {
          const topped = await apiSend<{ walletMinor: number }>("post", "/wallets/topups", {
            customerId,
            amountMinor: remainingCashMinor,
            method: "cash",
          });
          nextWalletMinor = topped.walletMinor;
        } catch (err) {
          const completed = sale.receipt ? sale : await apiGet<Sale>(`/sales/${sale.id}`);
          setReceipt(completed);
          setCart([]);
          setBank("");
          setCashTouched(false);
          setPayFromWallet(false);
          setWalletAmount("");
          setWalletAmountTouched(false);
          setError(`Sale saved. Wallet top-up failed: ${apiMessage(err)}`);
          await client.invalidateQueries({ queryKey: ["sales"] });
          await client.invalidateQueries({ queryKey: ["dashboard"] });
          return;
        }
      }
      const completed = sale.receipt ? sale : await apiGet<Sale>(`/sales/${sale.id}`);
      setReceipt(completed);
      setCart([]);
      setBank("");
      setCashTouched(false);
      setPayFromWallet(false);
      setWalletAmount("");
      setWalletAmountTouched(false);
      setAddRemainingToWallet(false);
      setWalletLeftMinor(customerId ? nextWalletMinor : null);
      const receiptNumber = completed.receipt?.receiptNumber ?? completed.receiptNumber;
      const saleMessage = receiptNumber ? `Sale saved. Receipt ${receiptNumber}.` : "Sale saved.";
      toast.success(
        remainingCashMinor > 0 && addRemainingToWallet
          ? `${saleMessage} ${formatPkr(remainingCashMinor)} added to wallet.`
          : saleMessage,
      );
      await client.invalidateQueries({ queryKey: ["sales"] });
      await client.invalidateQueries({ queryKey: ["dashboard"] });
      await client.invalidateQueries({ queryKey: ["customers"] });
      if (customerId) await client.invalidateQueries({ queryKey: ["wallet", customerId] });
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
              <div className="pos-customer">
                <span>Customer</span>
                <div
                  className="pos-customer-control"
                  onBlur={(event) => {
                    if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setCustomerMenuOpen(false);
                  }}
                >
                  <Input
                    value={customerMenuOpen ? customerQuery : selectedCustomer?.name ?? ""}
                    placeholder="Walk-in"
                    aria-label="Search customer by name"
                    onFocus={() => {
                      setCustomerMenuOpen(true);
                      setCustomerQuery("");
                    }}
                    onChange={(event) => {
                      setCustomerQuery(event.target.value);
                      setCustomerMenuOpen(true);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Escape") setCustomerMenuOpen(false);
                    }}
                  />
                  <button type="button" className="pos-customer-search" onClick={() => setCustomerMenuOpen(true)}>
                    Search
                  </button>
                  {access.permissions.includes("customers.manage") ? (
                    <button
                      type="button"
                      className="pos-customer-add"
                      aria-label={showNewCustomer ? "Close add customer" : "Add customer"}
                      onClick={() => {
                        setShowNewCustomer((open) => !open);
                        setCustomerMenuOpen(false);
                      }}
                    >
                      {showNewCustomer ? "Close" : "Add"}
                    </button>
                  ) : null}
                  {customerMenuOpen ? (
                    <div className="pos-customer-menu" role="listbox" aria-label="Customers">
                      <button
                        type="button"
                        className={customerId === "" ? "active" : ""}
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          setCustomerId("");
                          setCustomerQuery("");
                          setCustomerMenuOpen(false);
                        }}
                      >
                        Walk-in
                      </button>
                      {customerChoices.map((customer) => (
                        <button
                          key={customer.id}
                          type="button"
                          className={customer.id === customerId ? "active" : ""}
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={() => {
                            setCustomerId(customer.id);
                            setCustomerQuery("");
                            setCustomerMenuOpen(false);
                          }}
                        >
                          {customer.name}
                        </button>
                      ))}
                      {customerChoices.length === 0 ? <p>No customer with that name.</p> : null}
                    </div>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
          {showNewCustomer && access.permissions.includes("customers.manage") ? (
            <form className="pos-new-customer" onSubmit={(event) => void addCustomer(event)}>
              <Field label="Name">
                <Input value={newCustomerName} onChange={(event) => setNewCustomerName(event.target.value)} />
              </Field>
              <Field label="Phone">
                <Input value={newCustomerPhone} onChange={(event) => setNewCustomerPhone(event.target.value)} />
              </Field>
              <Button type="submit" disabled={savingCustomer}>
                {savingCustomer ? "Saving customer..." : "Save customer"}
              </Button>
            </form>
          ) : null}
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
          {customerId && access.permissions.includes("wallet.read") ? (
            <div className="wallet-box">
              <div>
                <span>Wallet</span>
                <strong>{wallet.isLoading ? "Loading..." : formatPkr(walletBalanceMinor)}</strong>
              </div>
              <label className="pos-check">
                <input
                  type="checkbox"
                  checked={payFromWallet}
                  disabled={walletBalanceMinor <= 0 || cart.length === 0}
                  onChange={(event) => {
                    setPayFromWallet(event.target.checked);
                    setWalletAmountTouched(false);
                    if (!event.target.checked) setWalletAmount("");
                  }}
                />
                Pay from wallet
              </label>
              {payFromWallet ? (
                <Field label="Wallet amount PKR">
                  <Input
                    value={walletAmount}
                    onChange={(event) => {
                      setWalletAmountTouched(true);
                      setWalletAmount(event.target.value);
                    }}
                  />
                </Field>
              ) : null}
              {payFromWallet ? <p>From wallet {formatPkr(walletPayMinor)}</p> : null}
              {payFromWallet && dueAfterWalletMinor > 0 ? <p>Still to pay {formatPkr(dueAfterWalletMinor)}</p> : null}
              <p>Wallet after this sale {formatPkr(walletAfterMinor)}</p>
            </div>
          ) : null}
          <Field label="Cash received PKR">
            <Input
              value={cash}
              onChange={(event) => {
                setCashTouched(true);
                setCash(event.target.value);
              }}
            />
          </Field>
          <dl className="sale-totals cash-summary">
            <div>
              <dt>Sale</dt>
              <dd>{formatPkr(totalMinor)}</dd>
            </div>
            {walletPayMinor > 0 ? (
              <div>
                <dt>From wallet</dt>
                <dd>{formatPkr(walletPayMinor)}</dd>
              </div>
            ) : null}
            {bankMinor > 0 ? (
              <div>
                <dt>Bank</dt>
                <dd>{formatPkr(bankMinor)}</dd>
              </div>
            ) : null}
            <div>
              <dt>Cash for sale</dt>
              <dd>{formatPkr(cashAppliedMinor)}</dd>
            </div>
            <div>
              <dt>Remaining</dt>
              <dd>{formatPkr(remainingCashMinor)}</dd>
            </div>
            {shortfallMinor > 0 ? (
              <div>
                <dt>Udhar</dt>
                <dd>{formatPkr(shortfallMinor)}</dd>
              </div>
            ) : null}
          </dl>
          {remainingCashMinor > 0 ? (
            <label className="pos-check">
              <input
                type="checkbox"
                checked={addRemainingToWallet}
                disabled={!customerId || !access.permissions.includes("wallet.topup")}
                onChange={(event) => setAddRemainingToWallet(event.target.checked)}
              />
              Add remaining to wallet
            </label>
          ) : null}
          {remainingCashMinor > 0 && !customerId ? (
            <p className="muted">Select or add a customer to save the remaining cash in the wallet. Otherwise it is change to return.</p>
          ) : null}
          {remainingCashMinor > 0 && customerId && !addRemainingToWallet ? (
            <p className="muted">Change to return {formatPkr(remainingCashMinor)}</p>
          ) : null}
          <button type="button" className="linkish" onClick={() => setShowPayOptions((open) => !open)}>
            {showPayOptions ? "Hide bank payment" : "Add bank payment"}
          </button>
          {showPayOptions ? (
            <div className="pay-options">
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
              {walletLeftMinor !== null ? ` · Wallet ${formatPkr(walletLeftMinor)}` : ""}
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

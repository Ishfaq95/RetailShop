import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { apiGet, apiGetPage, apiMessage, apiSend } from "../api/client";
import { Banner, Button, Field, Input, Page, Pager, QueryState, Select, Table } from "../components/ui";
import { queryError, useBranches } from "../hooks";
import { formatPkr, rupeesToMinor } from "../lib/money";
import type { Access } from "../types";

type Supplier = { id: string; name: string; balanceMinor: number };
type Purchase = { id: string; supplierId: string; status: string; totalMinor: number; receivedValueMinor: number };
type Product = { id: string; name: string; variants: Array<{ id: string; sku: string; defaultPriceMinor: number }> };
type Customer = { id: string; name: string; receivableMinor: number; walletMinor: number };
type Sale = {
  id: string;
  receiptNumber: string;
  status: string;
  totalMinor: number;
  paymentStatus: string;
  lines: Array<{ id: string; name: string; quantity: string; returnedQuantity: string }>;
};
type Order = {
  id: string;
  orderNumber: string;
  status: string;
  totalMinor: number;
  postedMinor: number;
  lines: Array<{ id: string; name: string; quantity: string; fulfilledQuantity: string }>;
};

export function PurchasingPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const branches = useBranches(true);
  const products = useQuery({ queryKey: ["products"], queryFn: () => apiGet<Product[]>("/products", { limit: "100" }) });
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: () => apiGet<Supplier[]>("/suppliers") });
  const purchases = useQuery({
    queryKey: ["purchases"],
    enabled: access.permissions.includes("purchases.read"),
    queryFn: () => apiGet<Purchase[]>("/purchases"),
  });
  const [error, setError] = useState<string | null>(null);
  const variants = (products.data ?? []).flatMap((product) => product.variants.map((variant) => ({ ...variant, name: product.name })));

  return (
    <Page title="Purchasing">
      {error ? <Banner tone="error">{error}</Banner> : null}
      {access.permissions.includes("suppliers.manage") ? (
        <form
          className="card"
          style={{ width: "100%", marginBottom: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiSend("post", "/suppliers", { name: String(form.get("name")), phone: String(form.get("phone") || "") || undefined });
              await client.invalidateQueries({ queryKey: ["suppliers"] });
            } catch (err) {
              setError(apiMessage(err));
            }
          }}
        >
          <Field label="Supplier name">
            <Input name="name" required />
          </Field>
          <Field label="Phone">
            <Input name="phone" />
          </Field>
          <Button type="submit">Add supplier</Button>
        </form>
      ) : null}
      {access.permissions.includes("purchases.manage") ? (
        <form
          className="card"
          style={{ width: "100%", marginBottom: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiSend("post", "/purchases", {
                supplierId: String(form.get("supplierId")),
                branchId: String(form.get("branchId")),
                receiveNow: form.get("receiveNow") === "on",
                lines: [
                  {
                    variantId: String(form.get("variantId")),
                    quantity: String(form.get("quantity")),
                    unitId: String(form.get("unitId")),
                    unitCostMinor: rupeesToMinor(String(form.get("cost"))),
                  },
                ],
              });
              await client.invalidateQueries({ queryKey: ["purchases"] });
            } catch (err) {
              setError(apiMessage(err));
            }
          }}
        >
          <Field label="Supplier">
            <Select name="supplierId" required>
              {(suppliers.data ?? []).map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Branch">
            <Select name="branchId" required>
              {(branches.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Variant">
            <Select name="variantId" required>
              {variants.map((variant) => (
                <option key={variant.id} value={variant.id}>
                  {variant.name} · {variant.sku}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Unit id">
            <Input name="unitId" required placeholder="Base unit id from catalogue" />
          </Field>
          <Field label="Quantity">
            <Input name="quantity" required />
          </Field>
          <Field label="Unit cost PKR">
            <Input name="cost" required />
          </Field>
          <label>
            <input name="receiveNow" type="checkbox" /> Receive now
          </label>
          <Button type="submit">Create purchase</Button>
        </form>
      ) : null}
      <QueryState loading={suppliers.isLoading} error={queryError(suppliers.error)} empty={(suppliers.data ?? []).length === 0}>
        <Table headers={["Supplier", "Balance"]}>
          {(suppliers.data ?? []).map((supplier) => (
            <tr key={supplier.id}>
              <td>{supplier.name}</td>
              <td>{formatPkr(supplier.balanceMinor)}</td>
            </tr>
          ))}
        </Table>
      </QueryState>
      {access.permissions.includes("purchases.read") ? (
        <>
          <h2>Purchases</h2>
          <QueryState loading={purchases.isLoading} error={queryError(purchases.error)} empty={(purchases.data ?? []).length === 0}>
            <Table headers={["Purchase", "Status", "Ordered", "Received", ""]}>
              {(purchases.data ?? []).map((purchase) => (
                <tr key={purchase.id}>
                  <td>{purchase.id}</td>
                  <td>{purchase.status}</td>
                  <td>{formatPkr(purchase.totalMinor)}</td>
                  <td>{formatPkr(purchase.receivedValueMinor)}</td>
                  <td className="row-actions">
                    {access.permissions.includes("purchases.receive") && purchase.status !== "received" ? (
                      <Button
                        className="secondary"
                        onClick={async () => {
                          const detail = await apiGet<{ lines: Array<{ variantId: string; quantity: string; receivedQuantity: string }> }>(
                            `/purchases/${purchase.id}`,
                          );
                          const line = detail.lines[0];
                          if (!line) return;
                          try {
                            await apiSend("post", `/purchases/${purchase.id}/receipts`, {
                              lines: [{ variantId: line.variantId, quantity: line.quantity }],
                            });
                            await client.invalidateQueries({ queryKey: ["purchases"] });
                          } catch (err) {
                            setError(apiMessage(err));
                          }
                        }}
                      >
                        Receive remaining
                      </Button>
                    ) : null}
                    {access.permissions.includes("purchases.pay") ? (
                      <Button
                        className="secondary"
                        onClick={async () => {
                          try {
                            await apiSend("post", "/supplier-payments", {
                              supplierId: purchase.supplierId,
                              purchaseId: purchase.id,
                              amountMinor: Math.max(purchase.receivedValueMinor, 1),
                              method: "cash",
                            });
                            await client.invalidateQueries({ queryKey: ["purchases"] });
                          } catch (err) {
                            setError(apiMessage(err));
                          }
                        }}
                      >
                        Pay received
                      </Button>
                    ) : null}
                  </td>
                </tr>
              ))}
            </Table>
          </QueryState>
        </>
      ) : null}
    </Page>
  );
}

export function PosPage() {
  const branches = useBranches(true);
  const [search, setSearch] = useState("");
  const products = useQuery({
    queryKey: ["products", "pos", search],
    queryFn: () => apiGet<Product[]>("/products", { limit: "100", ...(search.trim() ? { q: search.trim() } : {}) }),
  });
  const customers = useQuery({
    queryKey: ["customers"],
    queryFn: () => apiGet<Customer[]>("/customers", { limit: "100" }),
    retry: false,
  });
  const [branchId, setBranchId] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [cart, setCart] = useState<Array<{ variantId: string; name: string; quantity: string; priceMinor: number }>>([]);
  const [cash, setCash] = useState("");
  const [bank, setBank] = useState("");
  const [receipt, setReceipt] = useState<Sale | null>(null);
  const [error, setError] = useState<string | null>(null);
  const visible = useMemo(
    () =>
      (products.data ?? []).flatMap((product) =>
        product.variants
          .filter((variant) => `${product.name} ${variant.sku}`.toLowerCase().includes(search.toLowerCase()))
          .map((variant) => ({ ...variant, name: product.name })),
      ),
    [products.data, search],
  );
  const totalMinor = cart.reduce((sum, line) => sum + Math.round(Number(line.quantity) * line.priceMinor), 0);

  return (
    <Page title="POS">
      {error ? <Banner tone="error">{error}</Banner> : null}
      <div className="grid grid-2">
        <div>
          <Field label="Search">
            <Input value={search} onChange={(event) => setSearch(event.target.value)} />
          </Field>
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
          <Table headers={["Item", "Price", ""]}>
            {visible.map((variant) => (
              <tr key={variant.id}>
                <td>
                  {variant.name} · {variant.sku}
                </td>
                <td>{formatPkr(variant.defaultPriceMinor)}</td>
                <td>
                  <Button
                    className="secondary"
                    onClick={() =>
                      setCart((current) => [...current, { variantId: variant.id, name: variant.name, quantity: "1", priceMinor: variant.defaultPriceMinor }])
                    }
                  >
                    Add
                  </Button>
                </td>
              </tr>
            ))}
          </Table>
        </div>
        <div className="card" style={{ width: "100%" }}>
          <h2>Cart</h2>
          {cart.map((line, index) => (
            <p key={`${line.variantId}-${index}`}>
              {line.name} × {line.quantity}
            </p>
          ))}
          <p>
            Estimated total {formatPkr(totalMinor)}. The server prices the sale.
          </p>
          <Field label="Cash PKR">
            <Input value={cash} onChange={(event) => setCash(event.target.value)} />
          </Field>
          <Field label="Bank PKR">
            <Input value={bank} onChange={(event) => setBank(event.target.value)} />
          </Field>
          <Button
            disabled={!branchId || cart.length === 0}
            onClick={async () => {
              setError(null);
              try {
                const payments = [
                  ...(rupeesToMinor(cash) > 0 ? [{ method: "cash" as const, amountMinor: rupeesToMinor(cash) }] : []),
                  ...(rupeesToMinor(bank) > 0 ? [{ method: "bank" as const, amountMinor: rupeesToMinor(bank) }] : []),
                ];
                const sale = await apiSend<Sale>("post", "/pos/sales", {
                  branchId,
                  customerId: customerId || null,
                  lines: cart.map((line) => ({ variantId: line.variantId, quantity: line.quantity })),
                  payments,
                });
                setReceipt(sale);
                setCart([]);
              } catch (err) {
                setError(apiMessage(err));
              }
            }}
          >
            Complete sale
          </Button>
          {receipt ? (
            <Banner tone="success">
              Receipt {receipt.receiptNumber} · {formatPkr(receipt.totalMinor)}
              <Button className="secondary" onClick={() => window.print()}>
                Reprint
              </Button>
            </Banner>
          ) : null}
        </div>
      </div>
    </Page>
  );
}

export function SalesPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const sales = useQuery({
    queryKey: ["sales", page],
    queryFn: () => apiGetPage<Sale[]>("/sales", { page: String(page), limit: "20" }),
  });
  const [selected, setSelected] = useState<Sale | null>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <Page title="Sales">
      {error ? <Banner tone="error">{error}</Banner> : null}
      <QueryState loading={sales.isLoading} error={queryError(sales.error)} empty={(sales.data?.data ?? []).length === 0}>
        <Table headers={["Receipt", "Status", "Payment", "Total", ""]}>
          {(sales.data?.data ?? []).map((sale) => (
            <tr key={sale.id}>
              <td>{sale.receiptNumber}</td>
              <td>{sale.status}</td>
              <td>{sale.paymentStatus}</td>
              <td>{formatPkr(sale.totalMinor)}</td>
              <td>
                <Button
                  className="secondary"
                  onClick={async () => {
                    setSelected(await apiGet<Sale>(`/sales/${sale.id}`));
                  }}
                >
                  Open
                </Button>
              </td>
            </tr>
          ))}
        </Table>
        <Pager
          page={sales.data?.meta.page ?? page}
          limit={sales.data?.meta.limit ?? 20}
          total={sales.data?.meta.total ?? 0}
          onPage={setPage}
        />
      </QueryState>
      {selected ? (
        <div className="card" style={{ width: "100%", marginTop: 16 }}>
          <h2>Receipt {selected.receiptNumber}</h2>
          {(selected.lines ?? []).map((line) => (
            <p key={line.id}>
              {line.name} × {line.quantity}
            </p>
          ))}
          <Button className="secondary" onClick={() => window.print()}>
            Reprint
          </Button>
          {access.permissions.includes("sales.return") && selected.status === "completed" ? (
            <form
              onSubmit={async (event) => {
                event.preventDefault();
                const form = new FormData(event.currentTarget);
                const line = selected.lines[0];
                if (!line) return;
                try {
                  await apiSend("post", `/sales/${selected.id}/returns`, {
                    reason: String(form.get("reason")),
                    lines: [{ saleLineId: line.id, quantity: String(form.get("quantity")), disposition: String(form.get("disposition")) }],
                    refunds: rupeesToMinor(String(form.get("refund") || "0"))
                      ? [{ method: "cash", amountMinor: rupeesToMinor(String(form.get("refund"))) }]
                      : [],
                  });
                  await client.invalidateQueries({ queryKey: ["sales"] });
                } catch (err) {
                  setError(apiMessage(err));
                }
              }}
            >
              <Field label="Return quantity">
                <Input name="quantity" required />
              </Field>
              <Field label="Disposition">
                <Select name="disposition">
                  <option value="restock">Restock</option>
                  <option value="damage">Damage</option>
                </Select>
              </Field>
              <Field label="Refund PKR">
                <Input name="refund" />
              </Field>
              <Field label="Reason">
                <Input name="reason" required />
              </Field>
              <Button type="submit">Post return</Button>
            </form>
          ) : null}
          {access.permissions.includes("sales.return") && selected.status === "completed" ? (
            <Button
              className="secondary"
              onClick={async () => {
                try {
                  await apiSend("post", `/sales/${selected.id}/cancel`, { reason: "Cancelled from website" });
                  await client.invalidateQueries({ queryKey: ["sales"] });
                } catch (err) {
                  setError(apiMessage(err));
                }
              }}
            >
              Cancel sale
            </Button>
          ) : null}
        </div>
      ) : null}
    </Page>
  );
}

export function OrdersPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const [page, setPage] = useState(1);
  const orders = useQuery({
    queryKey: ["orders", page],
    queryFn: () => apiGetPage<Order[]>("/orders", { page: String(page), limit: "20" }),
  });
  const [selected, setSelected] = useState<Order | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function refresh(id: string) {
    setSelected(await apiGet<Order>(`/orders/${id}`));
    await client.invalidateQueries({ queryKey: ["orders"] });
  }

  return (
    <Page title="Orders">
      {error ? <Banner tone="error">{error}</Banner> : null}
      <QueryState loading={orders.isLoading} error={queryError(orders.error)} empty={(orders.data?.data ?? []).length === 0}>
        <Table headers={["Order", "Status", "Total", "Posted", ""]}>
          {(orders.data?.data ?? []).map((order) => (
            <tr key={order.id}>
              <td>{order.orderNumber}</td>
              <td>{order.status}</td>
              <td>{formatPkr(order.totalMinor)}</td>
              <td>{formatPkr(order.postedMinor)}</td>
              <td>
                <Button className="secondary" onClick={() => refresh(order.id)}>
                  Open
                </Button>
              </td>
            </tr>
          ))}
        </Table>
        <Pager
          page={orders.data?.meta.page ?? page}
          limit={orders.data?.meta.limit ?? 20}
          total={orders.data?.meta.total ?? 0}
          onPage={setPage}
        />
      </QueryState>
      {selected ? (
        <div className="card" style={{ width: "100%", marginTop: 16 }}>
          <h2>{selected.orderNumber}</h2>
          {(selected.lines ?? []).map((line) => (
            <p key={line.id}>
              {line.name} ordered {line.quantity}, fulfilled {line.fulfilledQuantity}
            </p>
          ))}
          {access.permissions.includes("orders.manage") ? (
            <div className="row-actions">
              <Button onClick={() => apiSend("post", `/orders/${selected.id}/confirm`, {}).then(() => refresh(selected.id)).catch((err) => setError(apiMessage(err)))}>
                Confirm
              </Button>
              <Button className="secondary" onClick={() => apiSend("post", `/orders/${selected.id}/status`, { status: "processing" }).then(() => refresh(selected.id)).catch((err) => setError(apiMessage(err)))}>
                Processing
              </Button>
              <Button className="secondary" onClick={() => apiSend("post", `/orders/${selected.id}/status`, { status: "ready" }).then(() => refresh(selected.id)).catch((err) => setError(apiMessage(err)))}>
                Ready
              </Button>
              <Button
                className="secondary"
                onClick={() =>
                  apiSend("post", `/orders/${selected.id}/reject`, { reason: "Rejected from website" })
                    .then(() => refresh(selected.id))
                    .catch((err) => setError(apiMessage(err)))
                }
              >
                Reject
              </Button>
            </div>
          ) : null}
          {access.permissions.includes("orders.fulfil") ? (
            <Button
              onClick={() => {
                const line = selected.lines[0];
                if (!line) return;
                apiSend("post", `/orders/${selected.id}/fulfil`, { lines: [{ lineId: line.id, quantity: line.quantity }] })
                  .then(() => refresh(selected.id))
                  .catch((err) => setError(apiMessage(err)));
              }}
            >
              Fulfil first line
            </Button>
          ) : null}
        </div>
      ) : null}
    </Page>
  );
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { apiGet, apiGetPage, apiMessage, apiSend } from "../api/client";
import { ReceiptPrint, type SaleReceipt } from "../components/ReceiptPrint";
import { useToast } from "../components/toast";
import { Banner, Button, Field, Input, OrderStatusBadge, Page, Pager, QueryState, Select, Table } from "../components/ui";
import { queryError, useBranches } from "../hooks";
import { formatPkr, rupeesToMinor } from "../lib/money";
import type { Access } from "../types";

type Supplier = { id: string; name: string; balanceMinor: number };
type Purchase = {
  id: string;
  supplierId: string;
  branchId: string;
  status: string;
  totalMinor: number;
  receivedValueMinor: number;
  paidMinor: number;
  outstandingMinor: number;
};
type Product = {
  id: string;
  name: string;
  baseUnitId: string;
  purchaseUnitId?: string | null;
  variants: Array<{ id: string; sku: string; defaultPriceMinor: number }>;
};
type Unit = { id: string; name: string; code: string };

function remainingQuantity(quantity: string, received: string) {
  const left = Number(quantity) - Number(received || "0");
  if (!Number.isFinite(left) || left <= 0) return "0";
  return String(left);
}
type Sale = {
  id: string;
  receiptNumber: string;
  status: string;
  totalMinor: number;
  paymentStatus: string;
  lines: Array<{ id: string; name: string; quantity: string; returnedQuantity: string }>;
  receipt?: SaleReceipt;
};
type Order = {
  id: string;
  orderNumber: string;
  status: string;
  totalMinor: number;
  postedMinor: number;
  fulfilmentType: string;
  deliveryAddress: string | null;
  statusHistory?: Array<{ from: string; to: string; reason: string | null; createdAt: string }>;
  lines: Array<{ id: string; name: string; quantity: string; fulfilledQuantity: string }>;
};

export function PurchasingPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const toast = useToast();
  const branches = useBranches(true);
  const products = useQuery({ queryKey: ["products"], queryFn: () => apiGet<Product[]>("/products", { limit: "100" }) });
  const units = useQuery({ queryKey: ["units"], queryFn: () => apiGet<Unit[]>("/units") });
  const suppliers = useQuery({ queryKey: ["suppliers"], queryFn: () => apiGet<Supplier[]>("/suppliers") });
  const purchases = useQuery({
    queryKey: ["purchases"],
    enabled: access.permissions.includes("purchases.read"),
    queryFn: () => apiGet<Purchase[]>("/purchases"),
  });
  const [error, setError] = useState<string | null>(null);
  const [variantId, setVariantId] = useState("");
  const [unitId, setUnitId] = useState("");
  const [extraLines, setExtraLines] = useState<
    Array<{ variantId: string; unitId: string; quantity: string; unitCostMinor: number; label: string }>
  >([]);
  const variants = (products.data ?? []).flatMap((product) =>
    product.variants.map((variant) => ({
      ...variant,
      name: product.name,
      unitId: product.purchaseUnitId || product.baseUnitId,
    })),
  );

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
              toast.success("Supplier added.");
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
            const currentVariantId = String(form.get("variantId") || "");
            const lines = [
              ...extraLines.map((line) => ({
                variantId: line.variantId,
                quantity: line.quantity,
                unitId: line.unitId,
                unitCostMinor: line.unitCostMinor,
              })),
              ...(currentVariantId
                ? [
                    {
                      variantId: currentVariantId,
                      quantity: String(form.get("quantity")),
                      unitId: String(form.get("unitId")),
                      unitCostMinor: rupeesToMinor(String(form.get("cost"))),
                    },
                  ]
                : []),
            ];
            if (lines.length === 0) {
              setError("Add at least one purchase item.");
              return;
            }
            try {
              await apiSend("post", "/purchases", {
                supplierId: String(form.get("supplierId")),
                branchId: String(form.get("branchId")),
                receiveNow: form.get("receiveNow") === "on",
                lines,
              });
              setExtraLines([]);
              await client.invalidateQueries({ queryKey: ["purchases"] });
              toast.success("Purchase saved.");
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
            <Select
              name="variantId"
              required={extraLines.length === 0}
              value={variantId}
              onChange={(event) => {
                const next = event.target.value;
                setVariantId(next);
                const selected = variants.find((variant) => variant.id === next);
                if (selected) setUnitId(selected.unitId);
              }}
            >
              <option value="">Select a product</option>
              {variants.map((variant) => (
                <option key={variant.id} value={variant.id}>
                  {variant.name} · {variant.sku}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Unit">
            <Select name="unitId" required={extraLines.length === 0} value={unitId} onChange={(event) => setUnitId(event.target.value)}>
              <option value="">Select a unit</option>
              {(units.data ?? []).map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.name} · {unit.code}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantity">
            <Input name="quantity" required={extraLines.length === 0} />
          </Field>
          <Field label="Unit cost PKR">
            <Input name="cost" required={extraLines.length === 0} />
          </Field>
          {extraLines.length > 0 ? (
            <Table headers={["Item", "Quantity", "Unit cost", ""]}>
              {extraLines.map((line, index) => (
                <tr key={`${line.variantId}-${index}`}>
                  <td>{line.label}</td>
                  <td>{line.quantity}</td>
                  <td>{formatPkr(line.unitCostMinor)}</td>
                  <td>
                    <Button className="secondary" type="button" onClick={() => setExtraLines((current) => current.filter((_, item) => item !== index))}>
                      Remove
                    </Button>
                  </td>
                </tr>
              ))}
            </Table>
          ) : null}
          <Button
            className="secondary"
            type="button"
            onClick={(event) => {
              const form = event.currentTarget.form;
              if (!form) return;
              const data = new FormData(form);
              const nextVariantId = String(data.get("variantId") || "");
              const nextUnitId = String(data.get("unitId") || "");
              const quantity = String(data.get("quantity") || "");
              const cost = String(data.get("cost") || "");
              const selected = variants.find((variant) => variant.id === nextVariantId);
              if (!nextVariantId || !nextUnitId || !quantity || !cost || !selected) {
                setError("Choose a product, unit, quantity, and unit cost before adding another item.");
                return;
              }
              setError(null);
              setExtraLines((current) => [
                ...current,
                {
                  variantId: nextVariantId,
                  unitId: nextUnitId,
                  quantity,
                  unitCostMinor: rupeesToMinor(cost),
                  label: `${selected.name} · ${selected.sku}`,
                },
              ]);
              setVariantId("");
              setUnitId("");
              const quantityInput = form.elements.namedItem("quantity");
              const costInput = form.elements.namedItem("cost");
              if (quantityInput instanceof HTMLInputElement) quantityInput.value = "";
              if (costInput instanceof HTMLInputElement) costInput.value = "";
            }}
          >
            Add another item
          </Button>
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
                          const detail = await apiGet<{
                            lines: Array<{ variantId: string; quantity: string; receivedQuantity: string }>;
                          }>(`/purchases/${purchase.id}`);
                          const lines = detail.lines
                            .map((line) => ({
                              variantId: line.variantId,
                              quantity: remainingQuantity(line.quantity, line.receivedQuantity),
                            }))
                            .filter((line) => line.quantity !== "0");
                          if (lines.length === 0) return;
                          try {
                            await apiSend("post", `/purchases/${purchase.id}/receipts`, { lines });
                            await client.invalidateQueries({ queryKey: ["purchases"] });
                            toast.success("Stock received.");
                          } catch (err) {
                            setError(apiMessage(err));
                          }
                        }}
                      >
                        Receive remaining
                      </Button>
                    ) : null}
                    {access.permissions.includes("purchases.pay") && purchase.outstandingMinor > 0 ? (
                      <Button
                        className="secondary"
                        onClick={async () => {
                          try {
                            await apiSend("post", "/supplier-payments", {
                              supplierId: purchase.supplierId,
                              purchaseId: purchase.id,
                              amountMinor: purchase.outstandingMinor,
                              method: "cash",
                            });
                            await client.invalidateQueries({ queryKey: ["purchases"] });
                            await client.invalidateQueries({ queryKey: ["suppliers"] });
                            toast.success("Supplier payment recorded.");
                          } catch (err) {
                            setError(apiMessage(err));
                          }
                        }}
                      >
                        Pay outstanding
                      </Button>
                    ) : null}
                    {access.permissions.includes("purchases.manage") && purchase.receivedValueMinor > 0 ? (
                      <Button
                        className="secondary"
                        onClick={async () => {
                          const detail = await apiGet<{
                            lines: Array<{ variantId: string; unitId: string; receivedQuantity: string }>;
                          }>(`/purchases/${purchase.id}`);
                          const lines = detail.lines
                            .filter((line) => Number(line.receivedQuantity) > 0)
                            .map((line) => ({
                              variantId: line.variantId,
                              unitId: line.unitId,
                              quantity: line.receivedQuantity,
                            }));
                          if (lines.length === 0) return;
                          try {
                            await apiSend("post", "/supplier-returns", {
                              supplierId: purchase.supplierId,
                              branchId: purchase.branchId,
                              purchaseId: purchase.id,
                              reason: "Returned from website",
                              lines,
                            });
                            await client.invalidateQueries({ queryKey: ["purchases"] });
                            await client.invalidateQueries({ queryKey: ["suppliers"] });
                            toast.success("Supplier return posted.");
                          } catch (err) {
                            setError(apiMessage(err));
                          }
                        }}
                      >
                        Return received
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

export function SalesPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const toast = useToast();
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
      {selected?.receipt ? <ReceiptPrint receipt={selected.receipt} /> : null}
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
                const saleLineId = String(form.get("saleLineId"));
                if (!saleLineId) return;
                try {
                  await apiSend("post", `/sales/${selected.id}/returns`, {
                    reason: String(form.get("reason")),
                    lines: [{ saleLineId, quantity: String(form.get("quantity")), disposition: String(form.get("disposition")) }],
                    refunds: rupeesToMinor(String(form.get("refund") || "0"))
                      ? [{ method: "cash", amountMinor: rupeesToMinor(String(form.get("refund"))) }]
                      : [],
                  });
                  await client.invalidateQueries({ queryKey: ["sales"] });
                  toast.success("Sale return posted.");
                } catch (err) {
                  setError(apiMessage(err));
                }
              }}
            >
              <Field label="Return item">
                <Select name="saleLineId" required>
                  {(selected.lines ?? []).map((line) => (
                    <option key={line.id} value={line.id}>
                      {line.name} · sold {line.quantity}
                      {line.returnedQuantity !== "0" ? ` · returned ${line.returnedQuantity}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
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
                  toast.success("Sale cancelled.");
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
  const toast = useToast();
  const [page, setPage] = useState(1);
  const orders = useQuery({
    queryKey: ["orders", page],
    queryFn: () => apiGetPage<Order[]>("/orders", { page: String(page), limit: "20" }),
  });
  const [selected, setSelected] = useState<Order | null>(null);
  const [fulfilQty, setFulfilQty] = useState<Record<string, string>>({});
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
              <td>
                <OrderStatusBadge status={order.status} />
              </td>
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
          <p className="muted order-detail-meta">
            <OrderStatusBadge status={selected.status} />
            <span>
              {selected.fulfilmentType}
              {selected.deliveryAddress ? ` · ${selected.deliveryAddress}` : ""}
            </span>
          </p>
          {(selected.lines ?? []).map((line) => (
            <div key={line.id} className="row-actions">
              <p>
                {line.name} ordered {line.quantity}, fulfilled {line.fulfilledQuantity}
              </p>
              {access.permissions.includes("orders.fulfil") ? (
                <Field label={`Fulfil ${line.name}`}>
                  <Input
                    value={fulfilQty[line.id] ?? ""}
                    onChange={(event) => setFulfilQty((current) => ({ ...current, [line.id]: event.target.value }))}
                  />
                </Field>
              ) : null}
            </div>
          ))}
          {(selected.statusHistory ?? []).map((entry, index) => (
            <p key={`${entry.to}-${index}`} className="muted">
              {entry.from} → {entry.to}
              {entry.reason ? ` · ${entry.reason}` : ""}
            </p>
          ))}
          {access.permissions.includes("orders.manage") ? (
            <div className="row-actions">
              {selected.status === "pending" ? (
                <Button onClick={() => apiSend("post", `/orders/${selected.id}/confirm`, {}).then(() => { toast.success("Order confirmed."); return refresh(selected.id); }).catch((err) => setError(apiMessage(err)))}>
                  Confirm
                </Button>
              ) : null}
              {selected.fulfilmentType === "pickup" && ["confirmed", "processing", "partially_fulfilled"].includes(selected.status) ? (
                <Button className="secondary" onClick={() => apiSend("post", `/orders/${selected.id}/status`, { status: "ready" }).then(() => { toast.success("Order marked ready."); return refresh(selected.id); }).catch((err) => setError(apiMessage(err)))}>
                  Ready
                </Button>
              ) : null}
              {selected.fulfilmentType === "delivery" && ["confirmed", "processing", "partially_fulfilled"].includes(selected.status) ? (
                <Button
                  className="secondary"
                  onClick={() =>
                    apiSend("post", `/orders/${selected.id}/status`, { status: "out_for_delivery" })
                      .then(() => {
                        toast.success("Order marked out for delivery.");
                        return refresh(selected.id);
                      })
                      .catch((err) => setError(apiMessage(err)))
                  }
                >
                  Out for delivery
                </Button>
              ) : null}
              <Button
                className="secondary"
                onClick={() =>
                  apiSend("post", `/orders/${selected.id}/reject`, { reason: "Rejected from website" })
                    .then(() => {
                      toast.success("Order rejected.");
                      return refresh(selected.id);
                    })
                    .catch((err) => setError(apiMessage(err)))
                }
              >
                Reject
              </Button>
              <Button
                className="secondary"
                onClick={() =>
                  apiSend("post", `/orders/${selected.id}/cancel`, { reason: "Cancelled from website" })
                    .then(() => {
                      toast.success("Order cancelled.");
                      return refresh(selected.id);
                    })
                    .catch((err) => setError(apiMessage(err)))
                }
              >
                Cancel
              </Button>
            </div>
          ) : null}
          {access.permissions.includes("orders.fulfil") ? (
            <Button
              onClick={() => {
                const lines = selected.lines
                  .map((line) => ({ lineId: line.id, quantity: (fulfilQty[line.id] ?? "").trim() }))
                  .filter((line) => line.quantity);
                if (lines.length === 0) {
                  setError("Enter a quantity for at least one line.");
                  return;
                }
                apiSend("post", `/orders/${selected.id}/fulfil`, {
                  lines,
                  idempotencyKey: `web-fulfil-${selected.id}-${Date.now()}`,
                })
                  .then(() => {
                    toast.success("Order fulfilment saved.");
                    return refresh(selected.id);
                  })
                  .catch((err) => setError(apiMessage(err)));
              }}
            >
              Fulfil entered quantities
            </Button>
          ) : null}
        </div>
      ) : null}
    </Page>
  );
}

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { apiGet, apiGetPage, apiMessage, apiSend, apiUpload } from "../api/client";
import { Banner, Button, Field, Input, Page, Pager, QueryState, Select, Table } from "../components/ui";
import { strings } from "../lib/strings";
import { queryError, useBranches } from "../hooks";
import { formatPkr, rupeesToMinor } from "../lib/money";
import type { Access } from "../types";

type Category = { id: string; name: string; active: boolean };
type Unit = { id: string; name: string; code: string };
type Conversion = { id: string; fromUnitId: string; toUnitId: string; factor: string };
type Variant = { id: string; sku: string; defaultPriceMinor: number; costMinor?: number | null };
type Product = {
  id: string;
  name: string;
  categoryId: string | null;
  baseUnitId: string;
  variants: Variant[];
  active: boolean;
};
type Balance = {
  id: string;
  branchId: string;
  variantId: string;
  onHand: string;
  reserved: string;
  available: string;
  lowStock: boolean;
};
type Movement = { id: string; type: string; quantity: string; variantId: string; branchId: string; reason: string | null };

export function CataloguePage({ access }: { access: Access }) {
  const client = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const categories = useQuery({ queryKey: ["categories"], queryFn: () => apiGet<Category[]>("/categories") });
  const units = useQuery({ queryKey: ["units"], queryFn: () => apiGet<Unit[]>("/units") });
  const conversions = useQuery({ queryKey: ["conversions"], queryFn: () => apiGet<Conversion[]>("/units/conversions") });
  const products = useQuery({
    queryKey: ["products", page, search],
    queryFn: () => apiGetPage<Product[]>("/products", { page: String(page), limit: "20", ...(search.trim() ? { q: search.trim() } : {}) }),
  });
  const prices = useQuery({ queryKey: ["prices"], queryFn: () => apiGet<Array<{ id: string; variantId: string; priceMinor: number }>>("/prices") });
  const canManage = access.permissions.includes("catalog.manage");

  return (
    <Page title="Catalogue">
      {error ? <Banner tone="error">{error}</Banner> : null}
      {canManage ? (
        <div className="grid grid-2">
          <form
            className="card"
            onSubmit={async (event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const form = new FormData(formElement);
              try {
                await apiSend("post", "/categories", { name: String(form.get("name")) });
                formElement.reset();
                await client.invalidateQueries({ queryKey: ["categories"] });
              } catch (err) {
                setError(apiMessage(err));
              }
            }}
          >
            <Field label="Category name">
              <Input name="name" required />
            </Field>
            <Button type="submit">Add category</Button>
          </form>
          <form
            className="card"
            onSubmit={async (event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const form = new FormData(formElement);
              try {
                await apiSend("post", "/units", {
                  name: String(form.get("name")),
                  code: String(form.get("code")),
                  dimension: "count",
                  precision: 0,
                });
                formElement.reset();
                await client.invalidateQueries({ queryKey: ["units"] });
              } catch (err) {
                setError(apiMessage(err));
              }
            }}
          >
            <Field label="Unit name">
              <Input name="name" required />
            </Field>
            <Field label="Unit code">
              <Input name="code" required />
            </Field>
            <Button type="submit">Add unit</Button>
          </form>
          <form
            className="card"
            onSubmit={async (event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const form = new FormData(formElement);
              try {
                await apiSend("post", "/units/conversions", {
                  fromUnitId: String(form.get("fromUnitId")),
                  toUnitId: String(form.get("toUnitId")),
                  factor: String(form.get("factor")),
                });
                formElement.reset();
                await client.invalidateQueries({ queryKey: ["conversions"] });
              } catch (err) {
                setError(apiMessage(err));
              }
            }}
          >
            <Field label="From unit">
              <Select name="fromUnitId" required>
                {(units.data ?? []).map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="To unit">
              <Select name="toUnitId" required>
                {(units.data ?? []).map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Factor">
              <Input name="factor" required />
            </Field>
            <Button type="submit">Add conversion</Button>
          </form>
          <form
            className="card"
            onSubmit={async (event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const form = new FormData(formElement);
              try {
                await apiSend("post", "/products", {
                  name: String(form.get("name")),
                  baseUnitId: String(form.get("baseUnitId")),
                  ...(String(form.get("categoryId") ?? "") ? { categoryId: String(form.get("categoryId")) } : {}),
                  variants: [
                    {
                      sku: String(form.get("sku")),
                      defaultPriceMinor: rupeesToMinor(String(form.get("price"))),
                      costMinor: rupeesToMinor(String(form.get("cost") || "0")),
                    },
                  ],
                });
                formElement.reset();
                await client.invalidateQueries({ queryKey: ["products"] });
              } catch (err) {
                setError(apiMessage(err));
              }
            }}
          >
            <Field label="Product name">
              <Input name="name" required />
            </Field>
            <Field label="SKU">
              <Input name="sku" required />
            </Field>
            <Field label="Base unit">
              <Select name="baseUnitId" required>
                {(units.data ?? []).map((unit) => (
                  <option key={unit.id} value={unit.id}>
                    {unit.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Category">
              <Select name="categoryId">
                <option value="">None</option>
                {(categories.data ?? []).map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Price PKR">
              <Input name="price" required />
            </Field>
            <Field label="Cost PKR">
              <Input name="cost" />
            </Field>
            <Button type="submit">Add product</Button>
          </form>
          <form
            className="card"
            onSubmit={async (event) => {
              event.preventDefault();
              const formElement = event.currentTarget;
              const form = new FormData(formElement);
              try {
                await apiSend("post", `/products/${String(form.get("productId"))}/variants`, {
                  sku: String(form.get("sku")),
                  defaultPriceMinor: rupeesToMinor(String(form.get("price"))),
                  costMinor: rupeesToMinor(String(form.get("cost") || "0")),
                });
                formElement.reset();
                await client.invalidateQueries({ queryKey: ["products"] });
              } catch (err) {
                setError(apiMessage(err));
              }
            }}
          >
            <Field label="Product">
              <Select name="productId" required>
                {(products.data?.data ?? []).map((product) => (
                  <option key={product.id} value={product.id}>
                    {product.name}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Variant SKU">
              <Input name="sku" required />
            </Field>
            <Field label="Price PKR">
              <Input name="price" required />
            </Field>
            <Field label="Cost PKR">
              <Input name="cost" />
            </Field>
            <Button type="submit">Add variant</Button>
          </form>
        </div>
      ) : null}
      <Field label={strings.searchProducts}>
        <Input
          value={search}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
          }}
        />
      </Field>
      <QueryState loading={products.isLoading} error={queryError(products.error)} empty={(products.data?.data ?? []).length === 0}>
        <Table headers={["Product", "SKU", "Price", "Image"]}>
          {(products.data?.data ?? []).flatMap((product) =>
            product.variants.map((variant) => (
              <tr key={variant.id}>
                <td>{product.name}</td>
                <td>{variant.sku}</td>
                <td>{formatPkr(variant.defaultPriceMinor)}</td>
                <td>
                  {canManage ? (
                    <Input
                      type="file"
                      accept="image/*"
                      onChange={async (event) => {
                        const file = event.target.files?.[0];
                        if (!file) return;
                        try {
                          await apiUpload(`/products/${product.id}/images`, file, "image");
                          await client.invalidateQueries({ queryKey: ["products"] });
                        } catch (err) {
                          setError(apiMessage(err));
                        }
                      }}
                    />
                  ) : (
                    "—"
                  )}
                </td>
              </tr>
            )),
          )}
        </Table>
        <Pager
          page={products.data?.meta.page ?? page}
          limit={products.data?.meta.limit ?? 20}
          total={products.data?.meta.total ?? 0}
          onPage={setPage}
        />
      </QueryState>
      <h2>Unit conversions</h2>
      <QueryState loading={conversions.isLoading} error={queryError(conversions.error)} empty={(conversions.data ?? []).length === 0}>
        <Table headers={["From", "To", "Factor"]}>
          {(conversions.data ?? []).map((conversion) => (
            <tr key={conversion.id}>
              <td>{(units.data ?? []).find((unit) => unit.id === conversion.fromUnitId)?.name ?? conversion.fromUnitId}</td>
              <td>{(units.data ?? []).find((unit) => unit.id === conversion.toUnitId)?.name ?? conversion.toUnitId}</td>
              <td>{conversion.factor}</td>
            </tr>
          ))}
        </Table>
      </QueryState>
      <h2>Price history</h2>
      <QueryState loading={prices.isLoading} error={queryError(prices.error)} empty={(prices.data ?? []).length === 0}>
        <Table headers={["Variant", "Price"]}>
          {(prices.data ?? []).map((price) => (
            <tr key={price.id}>
              <td>{price.variantId}</td>
              <td>{formatPkr(price.priceMinor)}</td>
            </tr>
          ))}
        </Table>
      </QueryState>
    </Page>
  );
}

export function InventoryPage({ access }: { access: Access }) {
  const client = useQueryClient();
  const branches = useBranches(true);
  const products = useQuery({ queryKey: ["products"], queryFn: () => apiGet<Product[]>("/products", { limit: "100" }) });
  const balances = useQuery({ queryKey: ["balances"], queryFn: () => apiGet<Balance[]>("/inventory/balances") });
  const movements = useQuery({ queryKey: ["movements"], queryFn: () => apiGet<Movement[]>("/inventory/movements") });
  const [error, setError] = useState<string | null>(null);
  const variants = (products.data ?? []).flatMap((product) =>
    product.variants.map((variant) => ({ ...variant, productName: product.name })),
  );

  return (
    <Page title="Inventory">
      {error ? <Banner tone="error">{error}</Banner> : null}
      {access.permissions.includes("inventory.adjust") ? (
        <form
          className="card"
          style={{ width: "100%", marginBottom: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiSend("post", "/inventory/adjustments", {
                branchId: String(form.get("branchId")),
                variantId: String(form.get("variantId")),
                quantity: String(form.get("quantity")),
                direction: String(form.get("direction")),
                type: String(form.get("type")),
                ...(String(form.get("reason") ?? "") ? { reason: String(form.get("reason")) } : {}),
                ...(String(form.get("cost") ?? "") ? { unitCostMinor: rupeesToMinor(String(form.get("cost"))) } : {}),
              });
              await client.invalidateQueries({ queryKey: ["balances"] });
              await client.invalidateQueries({ queryKey: ["movements"] });
            } catch (err) {
              setError(apiMessage(err));
            }
          }}
        >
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
                  {variant.productName} · {variant.sku}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantity">
            <Input name="quantity" required />
          </Field>
          <Field label="Direction">
            <Select name="direction">
              <option value="increase">Increase</option>
              <option value="decrease">Decrease</option>
            </Select>
          </Field>
          <Field label="Type">
            <Select name="type">
              <option value="opening">Opening</option>
              <option value="adjustment">Adjustment</option>
              <option value="damage">Damage</option>
              <option value="loss">Loss</option>
            </Select>
          </Field>
          <Field label="Reason">
            <Input name="reason" />
          </Field>
          <Field label="Unit cost PKR">
            <Input name="cost" />
          </Field>
          <Button type="submit">Post adjustment</Button>
        </form>
      ) : null}
      {access.permissions.includes("inventory.count") ? (
        <form
          className="card"
          style={{ width: "100%", marginBottom: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiSend("post", "/inventory/counts", {
                branchId: String(form.get("branchId")),
                lines: [{ variantId: String(form.get("variantId")), countedQuantity: String(form.get("countedQuantity")) }],
              });
              await client.invalidateQueries({ queryKey: ["balances"] });
            } catch (err) {
              setError(apiMessage(err));
            }
          }}
        >
          <h2>Stock count</h2>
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
                  {variant.sku}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Counted quantity">
            <Input name="countedQuantity" required />
          </Field>
          <Button type="submit">Post count</Button>
        </form>
      ) : null}
      {access.permissions.includes("inventory.transfer") ? (
        <form
          className="card"
          style={{ width: "100%", marginBottom: 16 }}
          onSubmit={async (event) => {
            event.preventDefault();
            const form = new FormData(event.currentTarget);
            try {
              await apiSend("post", "/inventory/transfers", {
                fromBranchId: String(form.get("fromBranchId")),
                toBranchId: String(form.get("toBranchId")),
                lines: [{ variantId: String(form.get("variantId")), quantity: String(form.get("quantity")) }],
              });
              await client.invalidateQueries({ queryKey: ["balances"] });
            } catch (err) {
              setError(apiMessage(err));
            }
          }}
        >
          <h2>Transfer</h2>
          <Field label="From">
            <Select name="fromBranchId" required>
              {(branches.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="To">
            <Select name="toBranchId" required>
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
                  {variant.sku}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Quantity">
            <Input name="quantity" required />
          </Field>
          <Button type="submit">Transfer stock</Button>
        </form>
      ) : null}
      <QueryState loading={balances.isLoading} error={queryError(balances.error)} empty={(balances.data ?? []).length === 0}>
        <Table headers={["Variant", "On hand", "Reserved", "Available", "Low"]}>
          {(balances.data ?? []).map((row) => (
            <tr key={row.id}>
              <td>{row.variantId}</td>
              <td>{row.onHand}</td>
              <td>{row.reserved}</td>
              <td>{row.available}</td>
              <td>{row.lowStock ? "Yes" : "No"}</td>
            </tr>
          ))}
        </Table>
      </QueryState>
      <h2>Movements</h2>
      <QueryState loading={movements.isLoading} error={queryError(movements.error)} empty={(movements.data ?? []).length === 0}>
        <Table headers={["Type", "Qty", "Variant", "Reason"]}>
          {(movements.data ?? []).map((row) => (
            <tr key={row.id}>
              <td>{row.type}</td>
              <td>{row.quantity}</td>
              <td>{row.variantId}</td>
              <td>{row.reason ?? "—"}</td>
            </tr>
          ))}
        </Table>
      </QueryState>
    </Page>
  );
}

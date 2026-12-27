import { expect, test } from "@playwright/test";

const api = "http://127.0.0.1:4000";

async function apiJson(path: string, init?: RequestInit) {
  const response = await fetch(`${api}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
  });
  const body = (await response.json()) as { data?: Record<string, unknown>; error?: { message?: string } };
  if (!response.ok) {
    throw new Error(body.error?.message ?? `API ${path} failed with ${response.status}`);
  }
  return body.data ?? {};
}

test("owner can sign in, search the catalogue, open orders, and skip to main content", async ({ page }) => {
  const health = await fetch(`${api}/health`);
  expect(health.ok).toBeTruthy();

  const stamp = Date.now().toString(36);
  const email = `e2e.owner.${stamp}@example.com`;
  const password = "Password123";
  const slug = `e2e-shop-${stamp}`;

  const registered = await apiJson("/api/v1/auth/register", {
    method: "POST",
    body: JSON.stringify({ name: "E2E Owner", email, password }),
  });
  const token = (registered.tokens as { accessToken: string }).accessToken;

  const shop = await apiJson("/api/v1/businesses", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: "E2E Shop", slug }),
  });
  const branchId = (shop.branch as { id: string }).id;

  const unit = await apiJson("/api/v1/units", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({ name: "Piece", code: "PCS", dimension: "count", precision: 0 }),
  });
  const product = await apiJson("/api/v1/products", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      name: "Green Tea",
      baseUnitId: unit.id,
      variants: [{ sku: "TEA-E2E", defaultPriceMinor: 12000, costMinor: 8000 }],
    }),
  });
  const variantId = (product.variants as Array<{ id: string }> | undefined)?.[0]?.id;
  if (!variantId) throw new Error("E2E product variant was not created");

  await apiJson("/api/v1/inventory/adjustments", {
    method: "POST",
    headers: { Authorization: `Bearer ${token}` },
    body: JSON.stringify({
      branchId,
      variantId,
      quantity: "2",
      direction: "increase",
      type: "opening",
      unitCostMinor: 8000,
    }),
  });

  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("heading", { name: "Dashboard" })).toBeVisible();

  await page.getByRole("link", { name: "Catalogue" }).click();
  await expect(page.getByRole("heading", { name: "Catalogue" })).toBeVisible();
  await page.getByLabel("Search products or SKU").fill("TEA-E2E");
  await expect(page.getByText("Green Tea")).toBeVisible();
  await page.getByLabel("Search products or SKU").fill("no-such-sku");
  await expect(page.getByText("No records yet.")).toBeVisible();

  await page.getByRole("link", { name: "Orders" }).click();
  await expect(page.getByRole("heading", { name: "Orders" })).toBeVisible();

  await page.keyboard.press("Tab");
  const skip = page.getByRole("link", { name: "Skip to main content" });
  await skip.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
});

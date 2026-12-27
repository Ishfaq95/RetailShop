import { Router } from "express";
import { ErrorCode } from "@retail/shared";
import { AppError } from "../../http/appError.js";
import { sendData } from "../../http/response.js";
import { asyncHandler } from "../../middleware/asyncHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import type { AuthService } from "../auth/auth.service.js";
import type { PaymentService } from "./payment.service.js";

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function providerLabel(provider: string) {
  if (provider === "jazzcash") return "JazzCash";
  if (provider === "easypaisa") return "Easypaisa";
  return provider;
}

function checkoutPage(action: string, fields: Record<string, string>, provider: string, orderNumber: string, amountMinor: number) {
  const label = providerLabel(provider);
  const inputs = Object.entries(fields)
    .map(([name, value]) => `<input type="hidden" name="${escapeHtml(name)}" value="${escapeHtml(value)}" />`)
    .join("");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Pay order ${escapeHtml(orderNumber)}</title>
  </head>
  <body>
    <h1>Pay with ${escapeHtml(label)}</h1>
    <p>Order ${escapeHtml(orderNumber)}. Amount PKR ${(amountMinor / 100).toFixed(2)}.</p>
    <p>You will continue on the ${escapeHtml(label)} payment page. This shop marks the order paid only after the provider response is verified.</p>
    <form method="post" action="${escapeHtml(action)}">
      ${inputs}
      <button type="submit">Continue to ${escapeHtml(label)}</button>
    </form>
    <script>document.forms[0].submit();</script>
  </body>
</html>`;
}

export function createCheckoutRouter(authService: AuthService, paymentService: PaymentService) {
  const router = Router();
  const auth = requireAuth(authService);

  router.post(
    "/customer/orders/:id/checkout",
    auth,
    asyncHandler(async (req, res) => {
      const orderId = req.params.id;
      if (!orderId) throw new AppError(ErrorCode.VALIDATION_ERROR, "Order id is required");
      sendData(res, await paymentService.startCustomerCheckout(req.auth!.userId, orderId), {}, 201);
    }),
  );

  router.get(
    "/public/checkout/:token",
    asyncHandler(async (req, res) => {
      const token = req.params.token;
      if (!token) throw new AppError(ErrorCode.VALIDATION_ERROR, "Checkout token is required");
      const checkout = await paymentService.getCheckout(token);
      const fields = { ...checkout.fields };
      delete fields.pp_Password;
      sendData(res, { ...checkout, fields });
    }),
  );

  router.post(
    "/payments/return/jazzcash",
    asyncHandler(async (req, res) => {
      const fields = Object.fromEntries(
        Object.entries(req.body ?? {}).map(([key, value]) => [key, typeof value === "string" ? value : String(value ?? "")]),
      );
      const result = await paymentService.handleJazzcashReturn(fields);
      res.redirect(paymentService.checkoutResultUrl(result.payment?.status === "paid" ? "paid" : "failed"));
    }),
  );

  router.all(
    "/payments/return/easypaisa",
    asyncHandler(async (req, res) => {
      const source = { ...(req.query ?? {}), ...(req.body ?? {}) } as Record<string, unknown>;
      const read = (key: string) => (typeof source[key] === "string" ? source[key] : undefined);
      const payload: { authToken?: string; orderRefNum?: string; status?: string } = {};
      const authToken = read("auth_token");
      const orderRefNum = read("orderRefNum") ?? read("orderRefNumber");
      const status = read("status");
      if (authToken) payload.authToken = authToken;
      if (orderRefNum) payload.orderRefNum = orderRefNum;
      if (status) payload.status = status;
      const result = await paymentService.handleEasypaisaReturn(payload);
      res.redirect(paymentService.checkoutResultUrl(result.payment?.status === "paid" ? "paid" : "failed"));
    }),
  );

  return router;
}

export function createCheckoutPageRouter(paymentService: PaymentService) {
  const router = Router();

  router.get(
    "/pay/result",
    asyncHandler(async (req, res) => {
      const status = req.query.status === "paid" ? "paid" : "failed";
      res.type("html").send(`<!doctype html>
<html lang="en">
  <head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1" /><title>Payment ${status}</title></head>
  <body>
    <h1>${status === "paid" ? "Payment verified" : "Payment was not completed"}</h1>
    <p>${status === "paid" ? "The shop has recorded this payment after verifying the provider response." : "The order is still unpaid. You can try JazzCash or Easypaisa again from the order."}</p>
  </body>
</html>`);
    }),
  );

  router.get(
    "/pay/:token",
    asyncHandler(async (req, res) => {
      const token = req.params.token;
      if (!token) throw new AppError(ErrorCode.VALIDATION_ERROR, "Checkout token is required");
      const checkout = await paymentService.getCheckout(token);
      res.type("html").send(checkoutPage(checkout.action, checkout.fields, checkout.provider, checkout.orderNumber, checkout.amountMinor));
    }),
  );

  return router;
}

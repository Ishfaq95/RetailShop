type Template = { title: string; body: string };

const templates: Record<string, Template> = {
  "order.created": { title: "New order", body: "Order {orderNumber} was submitted." },
  "order.status_changed": { title: "Order updated", body: "Order {orderNumber} is now {status}." },
  "order.ready": { title: "Ready for pickup", body: "Order {orderNumber} is ready for pickup." },
  "order.out_for_delivery": { title: "Out for delivery", body: "Order {orderNumber} is out for delivery." },
  "order.delivered": { title: "Order completed", body: "Order {orderNumber} was completed." },
  "payment.status_changed": { title: "Payment updated", body: "A payment is now {status}." },
  "stock.changed": { title: "Stock changed", body: "Stock changed at this shop." },
  "dashboard.counters_changed": { title: "Dashboard updated", body: "Shop counters changed." },
  "staff.operational_update": { title: "Staff update", body: "{summary}" },
};

export const supportedLocales = ["en"] as const;

export function resolveLocale(locale?: string) {
  const requested = locale?.trim().toLowerCase().split("-")[0];
  return supportedLocales.includes(requested as (typeof supportedLocales)[number]) ? requested : "en";
}

export function renderTemplate(type: string, payload: Record<string, unknown>, locale = "en") {
  resolveLocale(locale);
  const template = templates[type] ?? { title: "Shop update", body: "A shop record changed." };
  const fill = (value: string) =>
    value.replace(/\{(\w+)\}/g, (_match, key: string) => {
      const field = payload[key];
      return field === undefined || field === null ? "" : String(field);
    });
  return { title: fill(template.title), body: fill(template.body).trim() };
}

export function deepLinkFor(type: string, payload: Record<string, unknown>) {
  if (typeof payload.orderId === "string") return `retailshop://order/${payload.orderId}`;
  if (type.startsWith("payment.")) return "retailshop://payments";
  if (type === "stock.changed") return "retailshop://stock";
  if (type === "dashboard.counters_changed") return "retailshop://dashboard";
  return "retailshop://notifications";
}

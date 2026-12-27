import { createCipheriv } from "node:crypto";

export type EasypaisaConfig = {
  storeId: string;
  hashKey: string;
  checkoutUrl: string;
  confirmUrl: string;
  returnUrl: string;
};

export function easypaisaAmount(amountMinor: number) {
  return (amountMinor / 100).toFixed(1);
}

export function easypaisaHash(fields: Record<string, string>, hashKey: string) {
  const payload = [
    `amount=${fields.amount ?? ""}`,
    `autoRedirect=${fields.autoRedirect ?? ""}`,
    `emailAddr=${fields.emailAddr ?? ""}`,
    `mobileNum=${fields.mobileNum ?? ""}`,
    `orderRefNum=${fields.orderRefNum ?? ""}`,
    `paymentMethod=${fields.paymentMethod ?? ""}`,
    `postBackURL=${fields.postBackURL ?? ""}`,
    `storeId=${fields.storeId ?? ""}`,
  ].join("&");
  const key = Buffer.from(hashKey, "utf8");
  if (![16, 24, 32].includes(key.length)) {
    throw new Error("Easypaisa hash key must be 16, 24, or 32 characters");
  }
  const algorithm = key.length === 16 ? "aes-128-ecb" : key.length === 24 ? "aes-192-ecb" : "aes-256-ecb";
  const cipher = createCipheriv(algorithm, key, null);
  return Buffer.concat([cipher.update(payload, "utf8"), cipher.final()]).toString("base64");
}

export function buildEasypaisaForm(input: {
  config: EasypaisaConfig;
  orderRefNum: string;
  amountMinor: number;
  expiry: Date;
}) {
  const fields: Record<string, string> = {
    amount: easypaisaAmount(input.amountMinor),
    storeId: input.config.storeId,
    postBackURL: input.config.returnUrl,
    orderRefNum: input.orderRefNum,
    autoRedirect: "1",
    expiryDate: jazzlessExpiry(input.expiry),
  };
  fields.merchantHashedReq = easypaisaHash(fields, input.config.hashKey);
  return { action: input.config.checkoutUrl, fields };
}

function jazzlessExpiry(date: Date) {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Karachi",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  return `${read("year")}${read("month")}${read("day")} ${read("hour")}${read("minute")}${read("second")}`;
}

export async function confirmEasypaisaPayment(config: EasypaisaConfig, authToken: string) {
  const body = new URLSearchParams({
    auth_token: authToken,
    postBackURL: config.returnUrl,
  });
  const response = await fetch(config.confirmUrl, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    redirect: "manual",
  });
  const location = response.headers.get("location") ?? "";
  const text = `${location} ${await response.text()}`;
  const status = /status=([^&\s]+)/i.exec(text)?.[1] ?? "";
  const orderRefNum = /orderRefNum(?:ber)?=([^&\s]+)/i.exec(text)?.[1] ?? "";
  return {
    ok: status.toLowerCase() === "success" || /"status"\s*:\s*"success"/i.test(text),
    orderRefNum: decodeURIComponent(orderRefNum),
    raw: text.slice(0, 500),
  };
}

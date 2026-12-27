import { createHmac, timingSafeEqual } from "node:crypto";

export type JazzcashConfig = {
  merchantId: string;
  password: string;
  integritySalt: string;
  checkoutUrl: string;
  returnUrl: string;
};

export function jazzcashSecureHash(fields: Record<string, string>, integritySalt: string) {
  const values = Object.keys(fields)
    .filter((key) => key.toLowerCase().startsWith("pp") && key !== "pp_SecureHash" && fields[key] !== "")
    .sort((left, right) => (left < right ? -1 : left > right ? 1 : 0))
    .map((key) => fields[key]);
  const message = `${integritySalt}&${values.join("&")}`;
  return createHmac("sha256", integritySalt).update(message, "utf8").digest("hex");
}

export function jazzcashHashesMatch(fields: Record<string, string>, integritySalt: string) {
  const actual = (fields.pp_SecureHash ?? "").toLowerCase();
  const expected = jazzcashSecureHash(fields, integritySalt).toLowerCase();
  const actualBuf = Buffer.from(actual);
  const expectedBuf = Buffer.from(expected);
  return actualBuf.length === expectedBuf.length && timingSafeEqual(actualBuf, expectedBuf);
}

export function jazzcashTimestamp(date = new Date()) {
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
  return `${read("year")}${read("month")}${read("day")}${read("hour")}${read("minute")}${read("second")}`;
}

export function buildJazzcashForm(input: {
  config: JazzcashConfig;
  txnRefNo: string;
  amountMinor: number;
  billReference: string;
  description: string;
  expiry: Date;
}) {
  const fields: Record<string, string> = {
    pp_Version: "1.1",
    pp_TxnType: "MWALLET",
    pp_Language: "EN",
    pp_MerchantID: input.config.merchantId,
    pp_Password: input.config.password,
    pp_TxnRefNo: input.txnRefNo,
    pp_Amount: String(input.amountMinor),
    pp_TxnCurrency: "PKR",
    pp_TxnDateTime: jazzcashTimestamp(),
    pp_BillReference: input.billReference.slice(0, 20),
    pp_Description: input.description.replace(/[<>*=%/:'"{}|]/g, " ").slice(0, 200),
    pp_TxnExpiryDateTime: jazzcashTimestamp(input.expiry),
    pp_ReturnURL: input.config.returnUrl,
  };
  fields.pp_SecureHash = jazzcashSecureHash(fields, input.config.integritySalt);
  return { action: input.config.checkoutUrl, fields };
}

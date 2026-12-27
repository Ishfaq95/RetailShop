import type { Membership } from "./types";

export function canUse(permissions: string[], required?: string | string[]) {
  if (!required) return true;
  const keys = Array.isArray(required) ? required : [required];
  return keys.some((key) => permissions.includes(key));
}

export function defaultExperience(_memberships: Membership[]): "staff" | "customer" {
  return "customer";
}

export function remainingQuantity(line: {
  quantity: string;
  fulfilledQuantity: string;
  cancelledQuantity?: string;
}) {
  const scale = 1_000_000;
  const toUnits = (value: string) => Math.round(Number(value) * scale);
  const remaining =
    toUnits(line.quantity) - toUnits(line.fulfilledQuantity) - toUnits(line.cancelledQuantity ?? "0");
  if (remaining <= 0) return "0";
  const whole = Math.trunc(remaining / scale);
  const fraction = String(remaining % scale)
    .padStart(6, "0")
    .replace(/0+$/, "");
  return fraction ? `${whole}.${fraction}` : String(whole);
}

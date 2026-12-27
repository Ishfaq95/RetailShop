export function formatPkr(minor: number | null | undefined) {
  const value = typeof minor === "number" ? minor : 0;
  return `PKR ${(value / 100).toFixed(2)}`;
}

export function rupeesToMinor(value: string) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return 0;
  return Math.round(amount * 100);
}

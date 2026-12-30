export function formatPkr(minor: number | null | undefined) {
  const value = typeof minor === "number" ? minor : 0;
  return `PKR ${(value / 100).toFixed(2)}`;
}

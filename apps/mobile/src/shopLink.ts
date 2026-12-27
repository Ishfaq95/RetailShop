export function parseShopSlug(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const deepLink = trimmed.match(/retailshop:\/\/shop\/([a-z0-9-]+)/i);
  if (deepLink?.[1]) return deepLink[1].toLowerCase();
  const path = trimmed.match(/\/shop\/([a-z0-9-]+)/i);
  if (path?.[1]) return path[1].toLowerCase();
  if (/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(trimmed.toLowerCase())) {
    return trimmed.toLowerCase();
  }
  return null;
}

export function formatPkr(minor: number): string {
  return `PKR ${(minor / 100).toFixed(2)}`;
}

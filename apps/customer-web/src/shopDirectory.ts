export function onlyAvailableShop<T extends { slug: string }>(
  shops: T[],
  total: number | undefined,
  search: string,
) {
  if (search.trim()) return null;
  if ((total ?? shops.length) !== 1) return null;
  return shops[0] ?? null;
}

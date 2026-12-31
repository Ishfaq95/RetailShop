export type PublicStock = {
  available?: string;
  status?: string;
};

function quantityIsZero(available: string) {
  const value = Number(available);
  return Number.isFinite(value) && value <= 0;
}

export function isOutOfStock(stock?: PublicStock) {
  if (!stock) return false;
  if (stock.available !== undefined && stock.available !== "") return quantityIsZero(stock.available);
  return stock.status === "out_of_stock";
}

export function stockLabel(stock?: PublicStock) {
  if (!stock) return "Stock unavailable";
  if (stock.available !== undefined && stock.available !== "") {
    if (quantityIsZero(stock.available)) return "Out of stock";
    return `Available ${stock.available}`;
  }
  if (stock.status === "out_of_stock") return "Out of stock";
  if (stock.status === "low") return "Low stock";
  if (stock.status === "in_stock" || stock.status === "available") return "In stock";
  return stock.status ?? "Stock unavailable";
}

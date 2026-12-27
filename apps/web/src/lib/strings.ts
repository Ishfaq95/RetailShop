export const strings = {
  skipToContent: "Skip to main content",
  offline: "You are offline. Check the network and try again.",
  loading: "Loading…",
  empty: "No records yet.",
  previousPage: "Previous page",
  nextPage: "Next page",
  pageStatus: (page: number, pages: number, total: number) => `Page ${page} of ${pages} · ${total} records`,
  searchProducts: "Search products or SKU",
  openMenu: "Open menu",
  closeMenu: "Close menu",
  mainNav: "Main",
  switchBusiness: "Switch business",
} as const;

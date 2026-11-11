export type SteamWishlistSort = "discount_desc" | "discount_asc" | "price_asc" | "price_desc" | "name_asc" | "name_desc" | "priority"

export type SortableSteamWishlistItem = {
  appid: number
  name: string | null
  discountPercent: number | null
  priceCents?: number | null
  priority: number | null
}

export const STEAM_WISHLIST_SORT_OPTIONS: { value: SteamWishlistSort; label: string }[] = [
  { value: "discount_desc", label: "Nejvyšší sleva" },
  { value: "discount_asc", label: "Nejnižší sleva" },
  { value: "price_asc", label: "Nejnižší cena" },
  { value: "price_desc", label: "Nejvyšší cena" },
  { value: "name_asc", label: "Název A–Z" },
  { value: "name_desc", label: "Název Z–A" },
  { value: "priority", label: "Pořadí na Steamu" },
]

export function sortSteamWishlist<T extends SortableSteamWishlistItem>(
  items: T[], sort: SteamWishlistSort, lookupName?: (appid: number) => string | null
): T[] {
  const nameOf = (item: T): string | null => item.name || lookupName?.(item.appid) || null
  const byName = (a: T, b: T) => {
    const first = nameOf(a), second = nameOf(b)
    if (first === null && second !== null) return 1
    if (first !== null && second === null) return -1
    return (first || "").localeCompare(second || "", "cs", { sensitivity: "base", numeric: true })
  }
  const byKnown = (a: number | null | undefined, b: number | null | undefined, desc: boolean) => {
    if (a == null && b == null) return 0
    if (a == null || !Number.isFinite(a)) return 1
    if (b == null || !Number.isFinite(b)) return -1
    return desc ? b - a : a - b
  }

  return [...items].sort((a, b) => {
    let result: number
    switch (sort) {
      case "discount_desc": result = byKnown(a.discountPercent, b.discountPercent, true); break
      case "discount_asc": result = byKnown(a.discountPercent, b.discountPercent, false); break
      case "price_asc": result = byKnown(a.priceCents, b.priceCents, false); break
      case "price_desc": result = byKnown(a.priceCents, b.priceCents, true); break
      case "name_desc": result = -byName(a, b); break
      case "name_asc": result = byName(a, b); break
      case "priority": result = byKnown(a.priority, b.priority, false); break
    }
    // Deterministic, keep source order for otherwise identical values.
    return result || a.appid - b.appid
  })
}

export function filterSteamWishlist<T extends SortableSteamWishlistItem>(
  items: T[], search: string, onlyDiscounted: boolean, lookupName?: (appid: number) => string | null
): T[] {
  const text = search.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLocaleLowerCase("cs")
  return items.filter(item => {
    if (onlyDiscounted && !(item.discountPercent != null && item.discountPercent > 0)) return false
    if (!text) return true
    const name = (item.name || lookupName?.(item.appid) || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("cs")
    return name.includes(text) || String(item.appid).includes(text)
  })
}

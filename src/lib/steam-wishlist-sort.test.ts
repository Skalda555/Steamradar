import { describe, expect, it } from "vitest"
import { filterSteamWishlist, sortSteamWishlist, type SortableSteamWishlistItem } from "./steam-wishlist-sort"

const games: SortableSteamWishlistItem[] = [
  {appid: 1, name: "Zebra", priceCents: 1999, discountPercent: 50, priority: 3},
  {appid: 2, name: "Ábel", priceCents: 299, discountPercent: 90, priority: 1},
  {appid: 3, name: "Beta", priceCents: null, discountPercent: null, priority: 2},
  {appid: 4, name: "Delta", priceCents: 199, discountPercent: 90, priority: 4},
]

describe("Steam wishlist sorting", () => {
  it("sorts highest and lowest discount with unknown values last", () => {
    expect(sortSteamWishlist(games, "discount_desc").map(g=>g.appid)).toEqual([2,4,1,3])
    expect(sortSteamWishlist(games, "discount_asc").map(g=>g.appid)).toEqual([1,2,4,3])
  })
  it("sorts prices numerically and keeps missing prices last", () => {
    expect(sortSteamWishlist(games, "price_asc").map(g=>g.appid)).toEqual([4,2,1,3])
    expect(sortSteamWishlist(games, "price_desc").map(g=>g.appid)).toEqual([1,2,4,3])
  })
  it("sorts by Czech alphabet and Steam wishlist priority", () => {
    expect(sortSteamWishlist(games, "name_asc").map(g=>g.appid)).toEqual([2,3,4,1])
    expect(sortSteamWishlist(games, "priority").map(g=>g.appid)).toEqual([2,3,1,4])
  })
  it("filters search with diacritics and discounts without dropping wishlist data", () => {
    expect(filterSteamWishlist(games, "abel", false).map(g=>g.appid)).toEqual([2])
    expect(filterSteamWishlist(games, "", true).map(g=>g.appid)).toEqual([1,2,4])
    expect(games).toHaveLength(4)
  })
})

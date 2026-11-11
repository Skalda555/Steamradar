import { describe, expect, it } from "vitest"
import { parseCheapSharkDeals } from "./cheapshark"

describe("CheapShark Steam-only parser", () => {
  const sample = {
    storeID: "1",
    steamAppID: "12345",
    dealID: "ab+/=",
    title: "Test game",
    salePrice: "4.99",
    normalPrice: "19.99",
    savings: "75.04",
    steamRatingPercent: "89",
  }

  it("accepts valid Steam discounts and preserves USD plus redirect attribution", () => {
    expect(parseCheapSharkDeals([sample])).toEqual([expect.objectContaining({
      appid: 12345,
      currency: "USD",
      store: "Steam",
      redirectUrl: "https://www.cheapshark.com/redirect?dealID=ab%2B%2F%3D",
      steamRatingPercent: 89,
    })])
  })
  it("does not double-encode already encoded CheapShark IDs", () => {
    const [deal] = parseCheapSharkDeals([{...sample, dealID: "pmoPndF2%2BFlQCFj%2Ffoo%3D"}])
    expect(deal.redirectUrl).toBe("https://www.cheapshark.com/redirect?dealID=pmoPndF2%2BFlQCFj%2Ffoo%3D")
  })
  it("rejects other stores, prices without discounts and missing Steam IDs", () => {
    expect(parseCheapSharkDeals([
      {...sample, storeID: "2"},
      {...sample, normalPrice: "4.99"},
      {...sample, steamAppID: null},
      {...sample, dealID: ""},
    ])).toEqual([])
  })
  it("deduplicates by Steam App ID using the cheapest Steam offer", () => {
    const results = parseCheapSharkDeals([sample, {...sample, salePrice: "3.99", dealID: "lower"}])
    expect(results).toHaveLength(1)
    expect(results[0].salePriceUsd).toBe(3.99)
  })
  it("does not silently accept malformed responses", () => {
    expect(() => parseCheapSharkDeals({message:"bad"})).toThrow()
  })
})

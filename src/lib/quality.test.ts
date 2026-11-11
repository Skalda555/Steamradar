import { describe, expect, it } from "vitest"
import { eligibleDeals, hasEnoughReviews, MIN_DISCOVERY_REVIEWS } from "./quality"
import { activeFilterCount } from "./filtering"
import { DEFAULT_FILTERS } from "./preferences"

describe("optional Steam review count limit", () => {
  it("does not exclude games with few or unknown reviews by default", () => {
    expect(MIN_DISCOVERY_REVIEWS).toBe(0)
    expect(hasEnoughReviews({ reviewCount: 0 })).toBe(true)
    expect(hasEnoughReviews({ reviewCount: 999 })).toBe(true)
    expect(hasEnoughReviews({ reviewCount: 1000 })).toBe(true)
    expect(hasEnoughReviews({ reviewCount: null })).toBe(true)
  })
  it("keeps every game by default and applies an optional explicit 1000 threshold", () => {
    const games = [{reviewCount: null}, {reviewCount: 82}, {reviewCount: 999},
      {reviewCount: 1000}, {reviewCount: 5000}]
    expect(eligibleDeals(games)).toEqual(games)
    expect(eligibleDeals(games, 1000)).toEqual(games.slice(3))
    expect(games).toHaveLength(5)
  })
  it("does not treat the default quality baseline as a manual active filter", () => {
    expect(DEFAULT_FILTERS.minReviewCount).toBe(0)
    expect(DEFAULT_FILTERS.minReviewPercent).toBe(0)
    expect(activeFilterCount(DEFAULT_FILTERS)).toBe(0)
  })
})

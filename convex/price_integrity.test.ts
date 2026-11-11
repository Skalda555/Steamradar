import { describe, expect, it } from "vitest"
import { reconcileSteamPrice } from "./price_integrity"

describe("Steam price integrity", () => {
  it("corrects a verified 100% free listing previously overwritten by appdetails", () => {
    expect(reconcileSteamPrice({ priceFinal: 499, priceFinalText: "Zdarma", discountPercent: 100 }).priceFinal).toBe(0)
  })
  it("does not guess free prices for inconsistent non-free listings", () => {
    expect(reconcileSteamPrice({ priceFinal: 499, priceFinalText: "4,99€", discountPercent: 100 }).priceFinal).toBe(499)
  })
  it("preserves ordinary discounted prices", () => {
    expect(reconcileSteamPrice({ priceFinal: 249, priceFinalText: "2,49€", discountPercent: 90 }).priceFinal).toBe(249)
  })
})

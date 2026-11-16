import { describe, expect, it } from "vitest"
import { formatPricePair } from "./format"

const rates = { rates: { CZK: 1, EUR: 25 }, rateDate: "2026-11-12", source: "ČNB", stale: false }

describe("formatPricePair", () => {
  it("shows EUR with an approximate CZK conversion", () => {
    expect(formatPricePair(1999, "EUR", rates).secondary).toContain("≈")
    expect(formatPricePair(1999, "EUR", rates).secondary?.replace("\u00a0", " ")).toContain("499,75 Kč")
  })

  it("shows CZK with an approximate EUR conversion", () => {
    expect(formatPricePair(2500, "CZK", rates).secondary).toContain("≈")
    expect(formatPricePair(2500, "CZK", rates).secondary?.replace("\u00a0", " ")).toContain("1,00 €")
  })

  it("does not invent a conversion when the source rate is unknown", () => {
    const pair = formatPricePair(1000, "USD", rates)
    expect(pair.primary).toContain("10,00")
    expect(pair.secondary).toBe("Přepočet CZK/EUR není dostupný")
  })

  it("keeps fallback text and does not show a conversion without numeric cents", () => {
    expect(formatPricePair(null, "EUR", rates, "Cena není zveřejněna")).toEqual({
      primary: "Cena není zveřejněna", secondary: null, title: null,
    })
  })

  it("does not assume a currency when Steam omits it", () => {
    const pair = formatPricePair(1000, null, rates)
    expect(pair.primary).toContain("měna neuvedena")
    expect(pair.secondary).toBe("Přepočet CZK/EUR není dostupný")
  })
})

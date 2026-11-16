import { render, screen } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { PriceDisplay } from "./price-display"

describe("PriceDisplay", () => {
  it("does not repeat an unavailable conversion message below every price", () => {
    render(<PriceDisplay cents={279} currency="EUR" />)

    expect(screen.getByText(/2,79/)).toBeInTheDocument()
    expect(screen.queryByText("Přepočet CZK/EUR není dostupný")).not.toBeInTheDocument()
  })
})

import { fireEvent, render, screen } from "@testing-library/react"
import { describe, expect, it, vi } from "vitest"
import { GGDealsPricePanel } from "./ggdeals-price-panel"

describe("GG.deals panel", () => {
  it("does not request prices until the user asks, then displays server errors", async () => {
    const fetchMock = vi.fn(async () => Response.json({ error: "GG.deals je dočasně nedostupné. Zkuste to později." }, { status: 502 }))
    vi.stubGlobal("fetch", fetchMock)
    render(<GGDealsPricePanel appid={100}/>)

    expect(fetchMock).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole("button", { name: "Porovnat ceny" }))

    expect(await screen.findByRole("alert")).toHaveTextContent("GG.deals je dočasně nedostupné. Zkuste to později.")
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock.mock.calls[0][0]).toContain("/api/ggdeals/lookup")
  })

  it("fetches when the user explicitly opens the compare dialog", async () => {
    const fetchMock = vi.fn(async (_url: string) => Response.json({ appid: 100, checkedAt: 1, region: "eu", price: null }))
    vi.stubGlobal("fetch", fetchMock)
    render(<GGDealsPricePanel appid={100} autoLoad/>)

    expect(await screen.findByText("GG.deals pro tuto hru aktuálně nemá cenová data.")).toBeInTheDocument()
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})

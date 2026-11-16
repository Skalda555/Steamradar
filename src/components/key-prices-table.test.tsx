import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { KeyPricePage } from "../routes/_app.ceny-klicu"
import { UserDataProvider } from "../lib/user-store"
import { CatalogProvider } from "../lib/catalog-provider"
import { DetailProvider } from "../lib/detail-context"

const wishlist = [
  { appid: 900001, name: "Wishlisted One", addedAt: 1, targetPrice: null, minDiscount: null, note: null },
  { appid: 900002, name: "Wishlisted Two", addedAt: 2, targetPrice: null, minDiscount: null, note: null },
]

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

function mockPriceApi(requestedAppIds: number[]) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    if (url.includes("/api/catalog?")) return Response.json({
      items: [], total: 0, page: 1, limit: 50000,
      catalog: { state: "complete", stale: false, running: false, lastSuccessAt: 1,
        products: 0, games: 0, steamItems: 0, totalAvailable: 0,
        coverage: { games: 0, taggedGames: 0, genreGames: 0, matchMetadataGames: 0, reviewedGames: 0, metacriticGames: 0 } },
    })
    if (url.endsWith("/api/steam/search")) return Response.json({
      term: "Baldur's Gate 3", searchedAt: 10,
      items: [{ appid: 4242, name: "Baldur's Gate 3", steamUrl: "https://store.steampowered.com/app/4242/",
        priceInitial: 5999, priceFinal: 5999, currency: "EUR", discountPercent: 0, image: null }],
    })
    if (url.endsWith("/api/steam/detail")) return Response.json({
      appid: 4242, fetchedAt: 11, spy: { tags: ["RPG", "Story Rich"], reviewPercent: 96, reviewCount: 500 },
      details: { genreIds: ["3"], genres: [], genreLabels: [], categories: [], shortDescription: "Steam game detail",
        developers: [], publishers: [], appType: "game", isFree: false, releaseDateText: "2023",
        releaseYear: 2023, platforms: ["win"], headerImage: null, currency: "EUR", priceInitial: 5999,
        priceFinal: 5999, priceInitialText: "59,99 €", priceFinalText: "59,99 €", discountPercent: 0, metacriticScore: null },
    })
    if (url.endsWith("/api/steam/wishlist-prices")) {
      const { items } = JSON.parse(String(init?.body)) as { items: typeof wishlist }
      return Response.json({
        items: items.map(game => ({ appid: game.appid, name: game.name, details: {
          headerImage: null, priceFinal: 1999, currency: "EUR", discountPercent: 20,
        } })),
        fetchedAt: 1,
      })
    }
    if (url.endsWith("/api/ggdeals/lookup")) {
      const { appid } = JSON.parse(String(init?.body)) as { appid: number }
      requestedAppIds.push(appid)
      return Response.json({
        appid,
        region: "eu",
        checkedAt: 1,
        source: "GG.deals",
        price: {
          appid,
          title: "Game",
          url: "https://gg.deals/game/game/",
          currency: "EUR",
          currentRetailCents: 1000,
          currentKeyshopsCents: 500,
          historicalRetailCents: null,
          historicalKeyshopsCents: null,
        },
      })
    }
    throw new Error(`Unexpected request: ${url}`)
  })
  vi.stubGlobal("fetch", fetchMock)
  return fetchMock
}

function renderPage() {
  Object.defineProperty(window, "localStorage", { configurable: true, value: {
    getItem: () => JSON.stringify({ watchlist: wishlist }), setItem: vi.fn(),
  } })
  return render(<UserDataProvider><CatalogProvider><DetailProvider><KeyPricePage/></DetailProvider></CatalogProvider></UserDataProvider>)
}

describe("key prices table", () => {
  it("loads one selected row directly into its price column", async () => {
    const requestedAppIds: number[] = []
    mockPriceApi(requestedAppIds)
    renderPage()

    expect(await screen.findByTestId("keyshop-price-cell-900001")).toHaveTextContent("—")
    fireEvent.click(screen.getByTestId("load-key-price-900001"))

    expect(await screen.findByTestId("ggdeals-row-prices-900001")).toHaveTextContent("Keyshopy: 5,00 €")
    expect(requestedAppIds).toEqual([900001])
  })

  it("loads all featured games sequentially into the whole price column", async () => {
    const requestedAppIds: number[] = []
    mockPriceApi(requestedAppIds)
    renderPage()

    fireEvent.click(screen.getByTestId("load-all-key-prices"))
    expect(await screen.findByText(/Hotovo: ceny načteny pro všech 2 her/, {}, { timeout: 10000 })).toBeInTheDocument()
    expect(requestedAppIds).toEqual(wishlist.map(game => game.appid))
    for (const game of wishlist) {
      expect(screen.getByTestId(`ggdeals-row-prices-${game.appid}`)).toHaveTextContent("Keyshopy: 5,00 €")
    }
  }, 30000)

  it("does not list the old pilot games when the wishlist is empty", async () => {
    Object.defineProperty(window, "localStorage", { configurable: true, value: {
      getItem: () => JSON.stringify({ watchlist: [] }), setItem: vi.fn(),
    } })
    mockPriceApi([])
    render(<UserDataProvider><CatalogProvider><DetailProvider><KeyPricePage/></DetailProvider></CatalogProvider></UserDataProvider>)

    expect(await screen.findByText(/Seznam přání je prázdný/)).toBeInTheDocument()
    expect(screen.queryByTestId("key-pilot-game")).not.toBeInTheDocument()
  })

  it("shows the Steam search above the wishlist games", () => {
    const { container } = renderPage()
    const search = container.querySelector('[aria-label="Najít hru a porovnat ceny"]')
    const games = container.querySelector('[data-testid="featured-games-section"]')

    expect(search).not.toBeNull()
    expect(games).not.toBeNull()
    expect(Boolean(search!.compareDocumentPosition(games!) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true)
  })

  it("opens the shared game detail from a Steam search result", async () => {
    mockPriceApi([])
    renderPage()

    fireEvent.change(screen.getByRole("searchbox", { name: "Název hry" }), { target: { value: "Baldur's Gate 3" } })
    fireEvent.click(screen.getByTestId("ggdeals-search-submit"))
    fireEvent.click(await screen.findByRole("button", { name: "Otevřít detail hry Baldur's Gate 3" }))

    expect(await screen.findByTestId("game-detail")).toHaveTextContent("Baldur's Gate 3")
    expect(await screen.findByText("Steam game detail")).toBeInTheDocument()
  })
})

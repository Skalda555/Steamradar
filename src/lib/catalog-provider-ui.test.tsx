import { fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { GameResults } from "../components/game-results"
import { FilterPanel } from "../components/filter-panel"
import { StatsRow } from "../components/stats-row"
import { DealsPagination } from "../components/deals-pagination"
import { DetailProvider } from "./detail-context"
import { filterGames } from "./filtering"
import { CatalogProvider, useCatalog } from "./catalog-provider"
import { UserDataProvider, useUserData } from "./user-store"

const catalogStatus = {
  state: "complete",
  stale: false,
  running: false,
  lastSuccessAt: 1_800_000_000_000,
  lastAttemptAt: 1_800_000_000_000,
  products: 3,
  games: 2,
  steamItems: 3,
  totalAvailable: 3,
  pages: 1,
  apiRequests: 3,
  durationMs: 100,
  coverage: { games: 2, taggedGames: 2, genreGames: 2, matchMetadataGames: 2, reviewedGames: 2, metacriticGames: 0 },
}

const catalogRows = [
  {
    product_key: "app:100", appid: 100, appType: "game", name: "Alpha Tactics",
    headerImage: null, steamUrl: "https://store.steampowered.com/app/100/", currency: "EUR",
    priceInitial: 2000, priceFinal: 1000, discountPercent: 50, reviewPercent: 91,
    reviewCount: 800, metacriticScore: null, releaseYear: 2024, platforms: ["win"],
    genres: ["strategy"], tags: ["Turn-Based Tactics", "Strategy"],
    steamTagWeights: [{ id: 1, name: "Turn-Based Tactics", weight: 50, rank: 1 }],
    tagSource: "steam-store-browse", categories: ["single_player"], isFree: false,
    firstSeenAt: 1_800_000_000_000, lastVerifiedAt: 1_800_000_000_000,
  },
  {
    product_key: "app:101", appid: 101, appType: "game", name: "Beta Adventure",
    headerImage: null, steamUrl: "https://store.steampowered.com/app/101/", currency: "EUR",
    priceInitial: 3000, priceFinal: 600, discountPercent: 80, reviewPercent: 84,
    reviewCount: 1200, metacriticScore: null, releaseYear: 2023, platforms: ["win"],
    genres: ["adventure"], tags: ["Adventure", "Story Rich"],
    steamTagWeights: [{ id: 2, name: "Adventure", weight: 30, rank: 1 }],
    tagSource: "steam-store-browse", categories: ["single_player"], isFree: false,
    firstSeenAt: 1_800_000_000_000, lastVerifiedAt: 1_800_000_000_000,
  },
  {
    product_key: "app:102", appid: 102, appType: "dlc", name: "Alpha DLC",
    steamUrl: "https://store.steampowered.com/app/102/", discountPercent: 50,
    genres: [], tags: [], platforms: [], categories: [], firstSeenAt: 1, lastVerifiedAt: 1,
  },
]

const localStorageMock = { getItem: vi.fn<() => string | null>(() => null), setItem: vi.fn() }

function CatalogScreen() {
  const { games, searchGames, searchedTerm, gamesLoading, status, searchNow, syncNow, mode } = useCatalog()
  const { state, setFilters } = useUserData()
  const liveSearchActive = mode === "search" && searchedTerm?.toLowerCase() === state.filters.search.trim().toLowerCase()
  const items = filterGames(liveSearchActive ? searchGames : games,
    { ...state.filters, search: liveSearchActive ? "" : state.filters.search }, state.profile,
    state.watchlist, Date.now(), [], Boolean(liveSearchActive))
  return <div>
    <form onSubmit={event => { event.preventDefault(); void searchNow(state.filters.search) }}>
      <input aria-label="Hledat v katalogu" value={state.filters.search}
        onChange={event => setFilters(current => ({ ...current, search: event.target.value }))}/>
      <button type="submit">Vyhledat</button>
    </form>
    <button type="button" onClick={() => void syncNow()}>Ověřit stav katalogu</button>
    <FilterPanel/>
    <DealsPagination/>
    <StatsRow items={items} status={status} loading={gamesLoading}/>
    <GameResults items={items} loading={gamesLoading}/>
    <output data-testid="wishlist-state">{state.watchlist.map(item => item.name).join(",")}</output>
  </div>
}

describe("local catalog UI integration", () => {
  beforeEach(() => {
    localStorageMock.getItem.mockReset().mockReturnValue(null)
    localStorageMock.setItem.mockReset()
    Object.defineProperty(window, "localStorage", { configurable: true, value: localStorageMock })
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes("/api/import/status")) return new Response(JSON.stringify(catalogStatus), { status: 200 })
      if (url.includes("/api/catalog")) return new Response(JSON.stringify({ items: catalogRows, total: 3, page: 1, limit: 50000, catalog: catalogStatus }), { status: 200 })
      if (url.includes("/api/steam/search")) {
        const term = JSON.parse(String((vi.mocked(fetch).mock.calls.at(-1)?.[1] as RequestInit | undefined)?.body)).term as string
        const isBaldurs = term.toLowerCase() === "baldurs"
        const item = isBaldurs
          ? { appid: 1086940, name: "Baldur's Gate 3", steamUrl: "https://store.steampowered.com/app/1086940/", priceInitial: 5999, priceFinal: 5999, currency: "EUR", discountPercent: 0, image: null }
          : { appid: 100, name: "Alpha Tactics", steamUrl: "https://store.steampowered.com/app/100/", priceInitial: 2000, priceFinal: 1000, currency: "EUR", discountPercent: 50, image: null }
        return new Response(JSON.stringify({ items: [item], term, searchedAt: Date.now() }), { status: 200 })
      }
      if (url.includes("/api/steam/detail")) return new Response(JSON.stringify({
        appid: 1086940, fetchedAt: Date.now(),
        details: { genreIds: ["3"], genres: [], genreLabels: [], categories: [], shortDescription: "Baldur details",
          developers: [], publishers: [], appType: "game", isFree: false, releaseDateText: null, releaseYear: null,
          platforms: ["win"], headerImage: null, currency: "EUR", priceInitial: 5999, priceFinal: 5999,
          priceInitialText: null, priceFinalText: null, discountPercent: 0, metacriticScore: null },
        spy: { tags: ["RPG", "Story Rich"], reviewPercent: 95, reviewCount: 1000 },
      }), { status: 200 })
      throw new Error(`Unexpected request ${url}`)
    }))
  })

  it("restores the last complete SQLite snapshot when the app opens", async () => {
    render(<UserDataProvider><CatalogProvider><DetailProvider><CatalogScreen/></DetailProvider></CatalogProvider></UserDataProvider>)

    expect(await screen.findAllByTestId("game-card")).toHaveLength(2)
    expect(vi.mocked(fetch).mock.calls.some(call => String(call[0]).includes("/api/catalog?limit=50000"))).toBe(true)
  })

  it("searches, filters, globally sorts the whole snapshot, and preserves wishlist actions", async () => {
    render(<UserDataProvider><CatalogProvider><DetailProvider><CatalogScreen/></DetailProvider></CatalogProvider></UserDataProvider>)

    fireEvent.change(screen.getByRole("textbox", { name: "Hledat v katalogu" }), { target: { value: "Alpha" } })
    fireEvent.click(screen.getByRole("button", { name: "Vyhledat" }))
    await screen.findByText("Alpha Tactics")
    expect(screen.getAllByText(/\/100/).length).toBeGreaterThan(0)
    expect(screen.queryByText("Beta Adventure")).not.toBeInTheDocument()

    fireEvent.change(screen.getByRole("textbox", { name: "Hledat v katalogu" }), { target: { value: "" } })
    await waitFor(() => expect(screen.getAllByTestId("game-card")).toHaveLength(2))
    expect(screen.getByTestId("metacritic-slider")).toBeDisabled()
    expect(screen.getByTestId("metacritic-coverage")).toHaveTextContent("0 z 2")
    expect(screen.getByText("Metacritic skóre nyní nejsou dostupná. Filtr je vypnutý a neovlivňuje výsledky.")).toBeInTheDocument()
    fireEvent.change(screen.getByTestId("sort-select"), { target: { value: "discount" } })
    await waitFor(() => {
      const ids = screen.getAllByTestId("game-card").map(card => card.getAttribute("data-appid"))
      expect(ids).toEqual(["101", "100"])
    })

    fireEvent.click(screen.getByTestId("genre-strategy"))
    await waitFor(() => expect(screen.getAllByTestId("game-card")).toHaveLength(1))
    expect(screen.getByText("Alpha Tactics")).toBeInTheDocument()
    expect(screen.getAllByTestId("stat-card")[0]).toHaveTextContent("1")

    fireEvent.click(screen.getByRole("button", { name: "Přidat do seznamu přání" }))
    expect(screen.getByTestId("wishlist-state")).toHaveTextContent("Alpha Tactics")
    fireEvent.click(screen.getByLabelText("Jen hry v seznamu přání"))
    await waitFor(() => expect(screen.getAllByTestId("game-card")).toHaveLength(1))
    expect(within(screen.getByTestId("game-card")).getByText("Alpha Tactics")).toBeInTheDocument()

    const requests = vi.mocked(fetch).mock.calls.map(call => String(call[0]))
    expect(requests.some(url => url.includes("/api/catalog?limit=50000"))).toBe(true)

    fireEvent.click(screen.getByRole("button", { name: "Ověřit stav katalogu" }))
    expect(await screen.findByTestId("catalog-age")).toHaveTextContent("Katalog aktualizován")
    expect(screen.getByTestId("steam-count-note")).toHaveTextContent("2 her v lokálním katalogu")
  })

  it("uses Steam live search for full-price titles outside the discounted catalog", async () => {
    render(<UserDataProvider><CatalogProvider><DetailProvider><CatalogScreen/></DetailProvider></CatalogProvider></UserDataProvider>)

    fireEvent.change(screen.getByRole("textbox", { name: "Hledat v katalogu" }), { target: { value: "baldurs" } })
    fireEvent.click(screen.getByRole("button", { name: "Vyhledat" }))

    expect(await screen.findByText("Baldur's Gate 3")).toBeInTheDocument()
    expect(vi.mocked(fetch).mock.calls.some(call => String(call[0]).includes("/api/steam/search"))).toBe(true)
    fireEvent.click(screen.getByRole("button", { name: "Otevřít detail hry Baldur's Gate 3" }))
    expect(await screen.findByTestId("game-detail")).toHaveTextContent("Baldur's Gate 3")
    expect(await screen.findByText("Baldur details")).toBeInTheDocument()
  })

  it("clears a saved Metacritic threshold when the catalog has no Metacritic data", async () => {
    localStorageMock.getItem.mockReturnValue(JSON.stringify({ filters: { minMetacritic: 80 } }))
    render(<UserDataProvider><CatalogProvider><DetailProvider><CatalogScreen/></DetailProvider></CatalogProvider></UserDataProvider>)

    await waitFor(() => expect(screen.getByTestId("metacritic-slider")).toBeDisabled())
    expect(screen.getByTestId("metacritic-slider")).toHaveValue("0")
    fireEvent.change(screen.getByRole("textbox", { name: "Hledat v katalogu" }), { target: { value: "Alpha" } })
    fireEvent.click(screen.getByRole("button", { name: "Vyhledat" }))
    await waitFor(() => expect(screen.getByText("Alpha Tactics")).toBeInTheDocument())
  })

  it("shows the last complete catalog as stale while refresh is pending", async () => {
    const staleStatus = { ...catalogStatus, stale: true }
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes("/api/import/status")) return new Response(JSON.stringify(staleStatus), { status: 200 })
      if (url.includes("/api/catalog")) return new Response(JSON.stringify({ items: catalogRows, total: 3, page: 1, limit: 50000, catalog: staleStatus }), { status: 200 })
      throw new Error(`Unexpected request ${url}`)
    }))
    render(<UserDataProvider><CatalogProvider><DetailProvider><CatalogScreen/></DetailProvider></CatalogProvider></UserDataProvider>)

    fireEvent.click(screen.getByRole("button", { name: "Ověřit stav katalogu" }))
    expect(await screen.findByTestId("catalog-stale")).toHaveTextContent("Katalog je zastaralý")
    expect(screen.getByTestId("steam-count-note")).toHaveTextContent("2 her v lokálním katalogu")
  })

  it("loads a multi-page catalog snapshot when total exceeds a single API page", async () => {
    const pagedStatus = { ...catalogStatus, products: 3, games: 2 }
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes("/api/import/status")) return new Response(JSON.stringify(pagedStatus), { status: 200 })
      if (url.includes("/api/catalog") && url.includes("page=1")) {
        return new Response(JSON.stringify({ items: [catalogRows[0]], total: 3, page: 1, limit: 1, catalog: pagedStatus }), { status: 200 })
      }
      if (url.includes("/api/catalog") && url.includes("page=2")) {
        return new Response(JSON.stringify({ items: [catalogRows[1]], total: 3, page: 2, limit: 1, catalog: pagedStatus }), { status: 200 })
      }
      if (url.includes("/api/catalog") && url.includes("page=3")) {
        return new Response(JSON.stringify({ items: [catalogRows[2]], total: 3, page: 3, limit: 1, catalog: pagedStatus }), { status: 200 })
      }
      throw new Error(`Unexpected request ${url}`)
    }))

    render(<UserDataProvider><CatalogProvider><DetailProvider><CatalogScreen/></DetailProvider></CatalogProvider></UserDataProvider>)

    expect(await screen.findAllByTestId("game-card")).toHaveLength(2)
    expect(screen.getByText("Alpha Tactics")).toBeInTheDocument()
    expect(screen.getByText("Beta Adventure")).toBeInTheDocument()
    const requests = vi.mocked(fetch).mock.calls.map(call => String(call[0]))
    expect(requests.some(url => url.includes("page=1"))).toBe(true)
    expect(requests.some(url => url.includes("page=2"))).toBe(true)
    expect(requests.some(url => url.includes("page=3"))).toBe(true)
  })

  it("displays available games from the last complete catalog even when refresh failed", async () => {
    const failedRefreshStatus = {
      ...catalogStatus,
      state: "stale",
      stale: true,
      running: false,
      error: "Steam API returned HTTP 429",
    }
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input)
      if (url.includes("/api/import/status")) return new Response(JSON.stringify(failedRefreshStatus), { status: 200 })
      if (url.includes("/api/catalog")) {
        return new Response(JSON.stringify({ items: catalogRows, total: 3, page: 1, limit: 50000, catalog: failedRefreshStatus }), { status: 200 })
      }
      throw new Error(`Unexpected request ${url}`)
    }))

    render(<UserDataProvider><CatalogProvider><DetailProvider><CatalogScreen/></DetailProvider></CatalogProvider></UserDataProvider>)

    expect(await screen.findAllByTestId("game-card")).toHaveLength(2)
    expect(screen.getByText("Alpha Tactics")).toBeInTheDocument()
    expect(screen.getByText("Beta Adventure")).toBeInTheDocument()
    expect(screen.getAllByTestId("stat-card")[0]).toHaveTextContent("2")

    fireEvent.click(screen.getByRole("button", { name: "Ověřit stav katalogu" }))
    expect(await screen.findByTestId("catalog-stale")).toHaveTextContent("Katalog je zastaralý")
    expect(screen.getAllByTestId("game-card")).toHaveLength(2)
    expect(screen.getAllByTestId("stat-card")[0]).toHaveTextContent("2")
  })
})

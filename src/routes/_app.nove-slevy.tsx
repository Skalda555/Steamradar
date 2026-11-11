import { createFileRoute } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { FilterPanel } from "../components/filter-panel"
import { GameResults } from "../components/game-results"
import { DealsPagination } from "../components/deals-pagination"
import { filterGames } from "../lib/filtering"
import { useUserData } from "../lib/user-store"
import { useCatalog } from "../lib/use-catalog"
import siteMetadata from "../metadata.json"

const page = siteMetadata["/nove-slevy"]

export const Route = createFileRoute("/_app/nove-slevy")({
  head: () => ({
    meta: [
      { title: page.title },
      { name: "description", content: page.description },
      { property: "og:title", content: page.title },
      { property: "og:description", content: page.description },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: NewDealsPage,
})

function NewDealsPage() {
  const { games, gamesLoading, fetchedAt, syncNow, syncing } = useCatalog()
  const { state } = useUserData()
  const [showFilters, setShowFilters] = useState(false)
  const [showSidebar, setShowSidebar] = useState(true)

  const items = useMemo(() => {
    // No historical sale-start information is retained in live-only mode.
    const filtered = filterGames(games, {...state.filters,search:""}, state.profile, state.watchlist,Date.now(),[...state.dislikedAppids,...state.ownedGames.map(g=>g.appid)])
      .filter(item=>item.game.discountPercent>0)
    if(state.filters.sort==="match")filtered.sort((a,b)=>b.game.discountPercent-a.game.discountPercent)
    return filtered
  }, [games, state.filters, state.profile, state.watchlist, state.dislikedAppids,state.ownedGames])

  return (
    <div className="space-y-5">
      <header className="radar-grid rounded-xl border border-border/80 p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
          Aktuální slevy
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold">Aktuální slevy na Steamu</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Zobrazujeme pouze aktuálně zlevněné hry z posledního ručního dotazu.
          Bez ukládání historie nemůžeme určit, kdy sleva začala.
        </p>
        <p className="mt-2 text-[11px] text-muted-foreground">
          {fetchedAt?`Načteno ze Steamu: ${new Date(fetchedAt).toLocaleString("cs-CZ")}`:"Zatím nejsou načtené žádné nabídky."}
          <button type="button" disabled={syncing} onClick={()=>void syncNow()} className="ml-3 text-primary underline disabled:opacity-50">Načíst aktuální slevy</button>
        </p>
      </header>

      <div className="flex justify-end">
        <button type="button" onClick={() => setShowSidebar(value => !value)}
          aria-pressed={showSidebar} data-testid="new-deals-sidebar-toggle"
          className="rounded-md border border-border bg-panel px-3 py-1.5 text-xs text-foreground hover:border-primary/50">
          {showSidebar ? "Skrýt filtry" : "Zobrazit filtry"}
        </button>
      </div>
      <div className={showSidebar ? "grid gap-4 lg:grid-cols-[260px_minmax(0,1fr)]" : "block"}>
        {showSidebar ? (
          <aside className="min-w-0 space-y-2">
            <button type="button" onClick={() => setShowFilters(value => !value)}
              aria-expanded={showFilters} data-testid="filter-toggle"
              className="inline-flex h-9 w-full items-center justify-center rounded-md border border-border bg-panel text-xs font-medium lg:hidden">
              {showFilters ? "Skrýt filtry" : "Filtry a řazení"}
            </button>
            <div className={showFilters ? "block" : "hidden lg:block"}>
              <FilterPanel />
            </div>
          </aside>
        ) : null}
        <div className="min-w-0 space-y-4">
          <GameResults
            items={items}
            loading={gamesLoading}
            fullWidth={!showSidebar}
            emptyTitle="Nejsou načtené žádné aktuální slevy"
            emptyMessage="Klikněte na Načíst aktuální slevy. Výsledky se uloží jen do paměti prohlížeče."
          />
          <DealsPagination />
        </div>
      </div>
    </div>
  )
}

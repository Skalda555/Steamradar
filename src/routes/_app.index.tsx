import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { CuratedRow } from "../components/curated-row";
import { FilterPanel } from "../components/filter-panel";
import { GameResults } from "../components/game-results";
import { StatsRow } from "../components/stats-row";
import { DealsPagination } from "../components/deals-pagination";
import {
  activeFilterCount,
  filterGames,
  type ScoredGame,
} from "../lib/filtering";
import { scoreGame } from "../lib/match";
import { isHiddenGem } from "../lib/personal-radar";
import { useUserData } from "../lib/user-store";
import { useCatalog } from "../lib/use-catalog";
import siteMetadata from "../metadata.json";

const page = siteMetadata["/"];

export const Route = createFileRoute("/_app/")({
  head: () => ({
    meta: [
      { title: page.title },
      { name: "description", content: page.description },
      { property: "og:title", content: page.title },
      { property: "og:description", content: page.description },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: DiscoverPage,
});

function DiscoverPage() {
  const navigate=useNavigate();
  const { games, searchGames, searchedTerm, gamesLoading, status, searchNow, syncNow, syncing, syncError, mode, steamTotalCount } = useCatalog();
  const { state, setFilters } = useUserData();
  const [showFilters, setShowFilters] = useState(false);
  const [showAllResults, setShowAllResults] = useState(false);
  const searchTerm = state.filters.search.trim();
  const liveSearchActive = mode === "search" && searchedTerm?.toLocaleLowerCase() === searchTerm.toLocaleLowerCase();
  const searchedGames = liveSearchActive ? searchGames : games;

  const ignoredIds = useMemo(()=>[...state.dislikedAppids,...state.ownedGames.map(g=>g.appid)], [state.dislikedAppids,state.ownedGames]);
  const scored = useMemo<ScoredGame[]>(
    () => searchedGames.filter(game=>!ignoredIds.includes(game.appid)).map(game => ({ game, match: scoreGame(game, state.profile) })),
    [searchedGames, state.profile, ignoredIds],
  );

  const filtered = useMemo(
    () => filterGames(searchedGames, {...state.filters,search:liveSearchActive?"":state.filters.search}, state.profile, state.watchlist, Date.now(), ignoredIds, Boolean(liveSearchActive)),
    [searchedGames, state.filters, state.profile, state.watchlist, ignoredIds, liveSearchActive],
  );

  const filtersActive = activeFilterCount(state.filters) > 0;
  const searching = gamesLoading;

  const topMatches = useMemo(
    () => [...scored].sort((a, b) => (b.match.score ?? -1) - (a.match.score ?? -1)),
    [scored],
  );
  const biggestDiscounts = useMemo(
    () =>
      [...scored].sort(
        (a, b) => b.game.discountPercent - a.game.discountPercent,
      ),
    [scored],
  );
  const hiddenGems = useMemo(
    () =>
      scored
        .filter(
          (item) => isHiddenGem(item.game,state.profile),
        )
        .sort((a, b) => (b.match.score ?? -1) - (a.match.score ?? -1)),
    [scored,state.profile],
  );
  const newDeals = useMemo(
    () => [...scored].sort((a, b) => (b.game.discountFirstObservedAt ?? b.game.firstSeenAt) - (a.game.discountFirstObservedAt ?? a.game.firstSeenAt)),
    [scored],
  );
  const valuePicks = useMemo(
    () =>
      scored
        .filter(
          (item) =>
            item.game.discountPercent >= 50 &&
            (item.game.reviewPercent ?? 0) >= 80 &&
            item.match.score !== null && item.match.score >= 55,
        )
        .sort((a, b) => (b.match.score ?? -1) - (a.match.score ?? -1)),
    [scored],
  );

  return (
    <div className="space-y-6">
      <section className="radar-grid overflow-hidden rounded-xl border border-border/80 p-5 sm:p-7">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
          Objevovat
        </p>
        <h1 className="mt-1.5 max-w-2xl font-display text-2xl font-bold leading-tight sm:text-3xl">
          Slevy na Steamu, které sedí vašemu stylu hraní
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Prohledávejte celý lokální katalog slev pro Česko. Filtry, řazení i Match Score
          pracují nad všemi položkami v SQLite; katalog se obnovuje při požadavku po 24 hodinách.
          Detailní informace doplníme při otevření konkrétní hry.
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
          <span className="rounded border border-primary/40 bg-primary/10 px-2 py-1 text-primary">
            Reálná data ze Steamu
          </span>
          <span className="rounded border border-border bg-panel/80 px-2 py-1 text-muted-foreground">
            Region: Česko (cc=CZ)
          </span>
          <span className="rounded border border-border bg-panel/80 px-2 py-1 text-muted-foreground">
            Měna podle Steamu
          </span>
          <span className="rounded border border-border bg-panel/80 px-2 py-1 text-muted-foreground">
            Bez databáze her a automatických scanů
          </span>
        </div>
      </section>

      <form className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-panel p-3" onSubmit={event=>{event.preventDefault();void searchNow(searchTerm)}}>
        <input aria-label="Název hry pro živé vyhledávání" data-testid="live-search-input" value={state.filters.search} onChange={event=>setFilters(f=>({...f,search:event.target.value}))} placeholder="Hledat na Steamu, např. Baldur’s Gate 3…" className="h-10 min-w-[200px] flex-1 rounded-md border border-border bg-background px-3 text-sm" />
        <button data-testid="live-search-submit" type="submit" disabled={syncing||searchTerm.length<2} className="h-10 rounded-md bg-primary px-4 text-sm font-semibold text-primary-foreground disabled:opacity-50">{syncing?"Načítám…":"Vyhledat hru"}</button>
        <button data-testid="live-deals-submit" type="button" onClick={()=>void syncNow()} disabled={syncing} className="h-10 rounded-md border border-primary/50 px-4 text-sm font-medium text-primary disabled:opacity-50">Aktuální slevy</button>
        {syncError?<p role="alert" className="w-full text-sm text-destructive">{syncError}</p>:null}
        <p className="w-full text-xs text-muted-foreground">{mode==="idle"?"Vyhledávání načte lokální SQLite katalog.":mode==="deals"?`Načten celý katalog: ${games.length.toLocaleString("cs-CZ")} her${steamTotalCount!==null?` z přibližně ${steamTotalCount.toLocaleString("cs-CZ")} Steam položek`:""}.`:`Nalezeno ${games.length.toLocaleString("cs-CZ")} her v lokálním katalogu.`}</p>
      </form>

      <StatsRow items={filtered} status={status} loading={gamesLoading || searching} steamTotalCount={mode==="deals"?steamTotalCount:null} />

      <div className="grid gap-4 lg:grid-cols-[260px_1fr]">
        <div className="space-y-2">
          <button
            type="button"
            onClick={() => setShowFilters((value) => !value)}
            aria-expanded={showFilters}
            data-testid="filter-toggle"
            className="inline-flex h-9 w-full items-center justify-center rounded-md border border-border bg-panel text-xs font-medium lg:hidden"
          >
            {showFilters ? "Skrýt filtry" : "Filtry a řazení"}
          </button>
          <div className={showFilters ? "block" : "hidden lg:block"}>
            <FilterPanel onReset={() => setShowAllResults(false)} />
          </div>
        </div>

        <div className="space-y-6">
          {searchTerm ? (
            <div data-testid="active-search-notice" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-xs">
              <span>Vyhledávání <strong>„{searchTerm}“</strong> omezuje výsledky i při změně Metacritic a ostatních filtrů.</span>
              <button type="button" onClick={() => setFilters(filters => ({ ...filters, search: "" }))}
                className="font-semibold text-primary hover:underline" data-testid="clear-search-notice">
                Zrušit vyhledávání
              </button>
            </div>
          ) : null}
          {!filtersActive && !showAllResults ? (
            <>
              <CuratedRow
                title="Nejlepší shody"
                description="Zlevněné hry s nejvyšší shodou s vaším profilem."
                items={topMatches}
                onShowAll={() => {
                  setShowAllResults(true);
                  setFilters((filters) => ({
                    ...filters,
                    sort: "match",
                    minMatch: 0,
                  }));
                }}
              />
              <CuratedRow
                title="Největší slevy"
                description="Podle aktuální slevy na Steamu."
                items={biggestDiscounts}
                onShowAll={() => {
                  setShowAllResults(true);
                  setFilters((filters) => ({ ...filters, sort: "discount" }));
                }}
              />
              <CuratedRow
                title="Skryté poklady"
                description="25–999 recenzí, alespoň 85 % pozitivních a vysoká shoda s ověřenými tagy."
                items={hiddenGems}
                onShowAll={() => { void navigate({to:"/osobni-radar"}); }}
              />
              <CuratedRow
                title="Další nabídky z aktuálního dotazu"
                description="Bez historie nelze určit přesný začátek slevy."
                items={newDeals}
                onShowAll={() => {
                  setShowAllResults(true);
                  setFilters((filters) => ({ ...filters, sort: "newDeals" }));
                }}
              />
              <CuratedRow
                title="Výhodné nabídky"
                description="Výrazná sleva, dobré hodnocení a použitelná shoda."
                items={valuePicks}
                onShowAll={() => {
                  setShowAllResults(true);
                  setFilters((filters) => ({
                    ...filters,
                    minDiscount: 50,
                    minReviewPercent: 80,
                    minMatch: 55,
                    sort: "match",
                  }));
                }}
              />
            </>
          ) : null}

          <GameResults
            items={filtered}
            loading={gamesLoading || searching}
            emptyTitle="Žádná hra neodpovídá filtrům"
            emptyMessage="Zkuste snížit minimální slevu nebo shodu, rozšířit žánry anebo zrušit vyloučené vlastnosti."
          />
          <DealsPagination />
        </div>
      </div>
    </div>
  );
}

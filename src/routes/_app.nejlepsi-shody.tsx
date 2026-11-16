import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { FilterPanel } from "../components/filter-panel";
import { GameResults } from "../components/game-results";
import { filterGames } from "../lib/filtering";
import { useUserData } from "../lib/user-store";
import { useCatalog } from "../lib/use-catalog";
import siteMetadata from "../metadata.json";

const page = siteMetadata["/nejlepsi-shody"];

export const Route = createFileRoute("/_app/nejlepsi-shody")({
  head: () => ({
    meta: [
      { title: page.title },
      { name: "description", content: page.description },
      { property: "og:title", content: page.title },
      { property: "og:description", content: page.description },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: BestMatchesPage,
});

const MIN_SCORE_OPTIONS = [0, 40, 55, 70, 80];

function BestMatchesPage() {
  const { games, searchGames, searchedTerm, gamesLoading, mode } = useCatalog();
  const { state } = useUserData();
  const searchTerm = state.filters.search.trim();
  const liveSearchActive = mode === "search" && searchedTerm?.toLocaleLowerCase() === searchTerm.toLocaleLowerCase();
  const visibleGames = liveSearchActive ? searchGames : games;
  const [minScore, setMinScore] = useState(55);
  const [showFilters, setShowFilters] = useState(false);

  const ranked = useMemo(() => {
    // Shared sidebar filters apply here too; the page-specific match threshold
    // is additive, while ranking remains based on personal match score.
    return filterGames(visibleGames, {
      ...state.filters,
      search: liveSearchActive ? "" : state.filters.search,
      sort: "match",
      minMatch: Math.max(minScore, state.filters.minMatch),
    }, state.profile, state.watchlist,Date.now(),[...state.dislikedAppids,...state.ownedGames.map(g=>g.appid)],Boolean(liveSearchActive));
  }, [visibleGames, state.filters, state.profile, state.watchlist, state.dislikedAppids,state.ownedGames,minScore,liveSearchActive]);

  return (
    <div className="space-y-5">
      <header className="radar-grid rounded-xl border border-border/80 p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
          Nejlepší shody
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold">
          Hry seřazené podle vašeho herního profilu
        </h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Skóre je deterministické: žánry 30 %, hratelnost 25 %, hodnocení na
          Steamu 20 %, osobní preference 15 % a cena 10 %. Silné negativní
          preference skóre snižují. Když Steam některou vlastnost neuvádí,
          SteamRadar ji nehodnotí jako negativní, ale označí ji jako neověřenou.
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <span className="text-[11px] text-muted-foreground">
            Minimální shoda:
          </span>
          {MIN_SCORE_OPTIONS.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setMinScore(value)}
              aria-pressed={minScore === value}
              className={
                minScore === value
                  ? "rounded border border-primary/60 bg-primary/15 px-2 py-1 text-[11px] text-primary"
                  : "rounded border border-border bg-panel px-2 py-1 text-[11px] text-muted-foreground hover:text-foreground"
              }
            >
              {value === 0 ? "vše" : `${value}+`}
            </button>
          ))}
        </div>
      </header>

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
            <FilterPanel />
          </div>
        </div>
        <GameResults
          items={ranked}
          loading={gamesLoading}
          emptyTitle="Žádná hra neodpovídá zvoleným filtrům"
          emptyMessage="Zkuste snížit minimální shodu či Metacritic nebo upravit ostatní filtry. Hry bez Metacritic skóre se při zapnutém filtru skryjí."
        />
      </div>
    </div>
  );
}

import { LayoutGrid, List, SearchX } from "lucide-react";
import { useEffect, useState } from "react";
import type { ScoredGame } from "../lib/filtering";
import { useGameDetail } from "../lib/detail-context";
import { useUserData } from "../lib/user-store";
import { GameCard } from "./game-card";
import { cn } from "../lib/utils";

const PAGE_SIZE = 60;

type Props = {
  items: ScoredGame[];
  loading: boolean;
  emptyTitle?: string;
  emptyMessage?: string;
  showToolbar?: boolean;
  fullWidth?: boolean;
};

export function GameResults({
  items,
  loading,
  emptyTitle = "Žádná hra neodpovídá filtrům",
  emptyMessage = "Zkuste snížit minimální slevu, rozšířit žánry nebo zrušit vyloučené vlastnosti.",
  showToolbar = true,
  fullWidth = false,
}: Props) {
  const [view, setView] = useState<"grid" | "list">("grid");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const { openGame } = useGameDetail();
  const { state, toggleWatchlist } = useUserData();
  const watched = new Set(state.watchlist.map((item) => item.appid));
  const visibleItems = items.slice(0, visibleCount);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [items]);

  return (
    <section
      className="space-y-3"
      data-testid="game-results"
      data-state={loading ? "loading" : "ready"}
    >
      {showToolbar ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {loading
              ? "Načítám nabídky ze Steamu…"
              : `${items.length} her v aktuálním výběru`}
          </p>
          <div className="flex items-center gap-1 rounded-md border border-border bg-panel p-0.5">
            <button
              type="button"
              onClick={() => setView("grid")}
              aria-pressed={view === "grid"}
              aria-label="Mřížka"
              className={cn(
                "inline-flex size-7 items-center justify-center rounded",
                view === "grid"
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground",
              )}
            >
              <LayoutGrid className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => setView("list")}
              aria-pressed={view === "list"}
              aria-label="Seznam"
              className={cn(
                "inline-flex size-7 items-center justify-center rounded",
                view === "list"
                  ? "bg-secondary text-foreground"
                  : "text-muted-foreground",
              )}
            >
              <List className="size-4" />
            </button>
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className={cn("grid gap-3 sm:grid-cols-2", fullWidth ? "lg:grid-cols-3 xl:grid-cols-4" : "xl:grid-cols-3")}> 
          {Array.from({ length: 6 }).map((_, index) => (
            <div
              key={index}
              className="h-[188px] animate-pulse rounded-lg border border-border/60 bg-panel"
              aria-hidden="true"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div
          data-testid="empty-state"
          className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-panel/60 px-6 py-12 text-center"
        >
          <SearchX className="size-6 text-muted-foreground" />
          <h3 className="font-display text-sm font-semibold">{emptyTitle}</h3>
          <p className="max-w-md text-xs text-muted-foreground">
            {emptyMessage}
          </p>
        </div>
      ) : (
        <div
          className={cn(
            "grid gap-3",
            view === "grid" ? (fullWidth ? "sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" : "sm:grid-cols-2 xl:grid-cols-3") : "grid-cols-1",
          )}
        >
          {visibleItems.map(({ game, match }) => (
            <GameCard
              key={game.appid}
              game={game}
              match={match}
              watched={watched.has(game.appid)}
              view={view}
              onOpen={() => openGame(game.appid)}
              onToggleWatch={() =>
                toggleWatchlist({
                  appid: game.appid,
                  name: game.name,
                  addedAt: Date.now(),
                  targetPrice: null,
                  minDiscount: null,
                  note: null,
                })
              }
            />
          ))}
        </div>
      )}

      {!loading && items.length > visibleItems.length ? (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            onClick={() => setVisibleCount((count) => count + PAGE_SIZE)}
            data-testid="load-more"
            className="inline-flex h-9 items-center rounded-md border border-border bg-panel px-4 text-xs font-medium text-foreground hover:border-primary/40"
          >
            Zobrazit dalších až 60 z již načtených ({items.length - visibleItems.length} zbývá)
          </button>
        </div>
      ) : null}
    </section>
  );
}

import { createFileRoute } from "@tanstack/react-router"
import { useMemo, useState } from "react"
import { ExternalLink, Heart, Trash2 } from "lucide-react"
import { formatDateTime } from "../lib/format"
import { PriceDisplay } from "../components/price-display"
import { scoreGame } from "../lib/match"
import { useGameDetail } from "../lib/detail-context"
import { useUserData } from "../lib/user-store"
import { useCatalog } from "../lib/use-catalog"
import { MatchPill } from "../components/game-card"
import siteMetadata from "../metadata.json"

const page = siteMetadata["/seznam-prani"]

export const Route = createFileRoute("/_app/seznam-prani")({
  head: () => ({
    meta: [
      { title: page.title },
      { name: "description", content: page.description },
      { property: "og:title", content: page.title },
      { property: "og:description", content: page.description },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: WatchlistPage,
})

function WatchlistPage() {
  const { games, gamesLoading, watchlistGames, refreshWatchlist, watchlistLoading } = useCatalog({ includeLowReview: true })
  const [refreshMessage,setRefreshMessage]=useState<string|null>(null)
  const { state, removeWatchlistItem } = useUserData()
  const { openGame } = useGameDetail()

  const rows = useMemo(() => {
    return state.watchlist.map((item) => {
      const game = watchlistGames.find((entry) => entry.appid === item.appid)
        ?? games.find((entry) => entry.appid === item.appid) ?? null
      return { item, game, match: game ? scoreGame(game, state.profile) : null }
    })
  }, [state.watchlist, state.profile, games, watchlistGames])

  return (
    <div className="space-y-5">
      <header className="radar-grid rounded-xl border border-border/80 p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
          Seznam přání
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold">Vaše hlídané hry</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Vlastní seznam uložený v tomto prohlížeči. Není to váš Steam seznam přání a SteamRadar se
          k němu nepřipojuje. Seznam slouží k uchování her a jejich Match Score.
          Ceny se ověřují na vyžádání přímo ze Steamu, bez ukládání do databáze.
        </p>
        {state.watchlist.length>0?<div className="mt-3 flex flex-wrap items-center gap-2">
          <button type="button" data-testid="refresh-wishlist-prices" disabled={watchlistLoading}
            onClick={()=>{setRefreshMessage(null);void refreshWatchlist(state.watchlist.map(x=>({appid:x.appid,name:x.name})))
              .then(count=>setRefreshMessage(`Získané aktuální ceny: ${count} (maximálně 20 her na dotaz).`))
              .catch(()=>setRefreshMessage("Steam nevrátil ceny některých her. Zkuste to později."))}}
            className="rounded-md border border-primary/50 px-3 py-2 text-xs font-medium text-primary disabled:opacity-50">
            {watchlistLoading?"Ověřuji ceny…":"Načíst aktuální ceny ze Steamu"}
          </button>
          {refreshMessage?<span role="status" className="text-xs text-muted-foreground">{refreshMessage}</span>:null}
        </div>:null}
      </header>

      {gamesLoading ? (
        <div className="h-40 animate-pulse rounded-lg border border-border/60 bg-panel" />
      ) : rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-border bg-panel/60 px-6 py-14 text-center">
          <Heart className="size-6 text-muted-foreground" />
          <h2 className="font-display text-sm font-semibold">Seznam přání je prázdný</h2>
          <p className="max-w-md text-xs text-muted-foreground">
            Přidejte hry tlačítkem se srdíčkem na kartě nebo v detailu hry. Seznam se ukládá do
            tohoto prohlížeče.
          </p>
        </div>
      ) : (
        <ul className="space-y-2" data-testid="watchlist">
          {rows.map(({ item, game, match }) => (
            <li
              key={item.appid}
              data-testid="watchlist-item"
              className="flex flex-col gap-3 rounded-lg border border-border/80 bg-card p-3 sm:flex-row sm:items-center"
            >
              <button
                type="button"
                onClick={() => openGame(item.appid)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
              >
                {game?.headerImage ? (
                  <img
                    src={game.headerImage}
                    alt={`Náhled hry ${game.name}`}
                    loading="lazy"
                    className="h-12 w-24 shrink-0 rounded border border-border/60 object-cover"
                  />
                ) : (
                  <div className="h-12 w-24 shrink-0 rounded border border-border/60 bg-panel" />
                )}
                <div className="min-w-0">
                  <p className="truncate font-display text-sm font-semibold">{item.name}</p>
                  <p className="text-[11px] text-muted-foreground">
                    {game
                      ? <><PriceDisplay cents={game.priceFinal} currency={game.currency} fallbackText={game.priceFinalText} /> · sleva {game.discountPercent} %</>
                      : "Aktuální cena zatím nenačtena"}
                  </p>
                  <p className="text-[10px] text-muted-foreground/80">
                    Přidáno {formatDateTime(item.addedAt)}
                    {game ? ` · ověřeno ${formatDateTime(game.lastSeenAt)}` : ""}
                  </p>
                </div>
              </button>

              <div className="flex flex-wrap items-end gap-2">
                {match ? <MatchPill score={match.score} /> : null}
                <div className="flex gap-1">
                  {game ? (
                    <a
                      href={game.steamUrl}
                      target="_blank"
                      rel="noreferrer noopener"
                      aria-label={`Otevřít ${item.name} na Steamu`}
                      className="inline-flex size-8 items-center justify-center rounded border border-border text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLink className="size-4" />
                    </a>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => removeWatchlistItem(item.appid)}
                    aria-label={`Odebrat ${item.name} ze seznamu přání`}
                    className="inline-flex size-8 items-center justify-center rounded border border-border text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

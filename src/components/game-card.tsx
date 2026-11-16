import { ExternalLink, Heart, ThumbsUp, EyeOff } from "lucide-react"
import type { MatchResult } from "../lib/match"
import { formatNumber } from "../lib/format"
import { PriceDisplay } from "./price-display"
import type { Game } from "../lib/types"
import { useUserData } from "../lib/user-store"
import { cn } from "../lib/utils"

type Props = {
  game: Game
  match: MatchResult
  watched: boolean
  view: "grid" | "list"
  onOpen: () => void
  onToggleWatch: () => void
}

export function MatchPill({ score }: { score: number | null }) {
  if (score === null) {
    return <span className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground" title="Chybí žánry a Steam tagy; skóre se nezobrazuje">
      Shoda <span className="numeric">neověřena</span>
    </span>
  }
  const tone =
    score >= 80
      ? "border-positive/40 bg-positive/10 text-positive"
      : score >= 60
        ? "border-primary/40 bg-primary/10 text-primary"
        : score >= 40
          ? "border-warning/40 bg-warning/10 text-warning"
          : "border-border bg-secondary text-muted-foreground"
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] font-semibold",
        tone,
      )}
    >
      Shoda <span className="numeric">{score}/100</span>
    </span>
  )
}

export function GameCard({ game, match, watched, view, onOpen, onToggleWatch }: Props) {
  const { state, toggleDisliked } = useUserData()
  // Selected genres must be visible on the card; otherwise the filter looks broken
  // when a matching genre is third or later in the official metadata.
  const genrePairs = game.genres.map((key, index) => ({ key, label: game.genreLabels[index] ?? key }))
  const selectedGenres = new Set(state.filters.genres)
  const orderedGenres = [...genrePairs].sort((a, b) => Number(selectedGenres.has(b.key)) - Number(selectedGenres.has(a.key)))
  const genreText = orderedGenres.length > 0
    ? orderedGenres.slice(0, 3).map((genre) => genre.label).join(" · ")
    : "Žánr nezjištěn"
  const allGenres = genrePairs.map((genre) => genre.label).join(" · ")

  return (
    <article
      data-testid="game-card"
      data-appid={game.appid}
      className={cn(
        "group relative flex overflow-hidden rounded-lg border border-border/80 bg-card transition-colors hover:border-primary/40",
        view === "grid" ? "flex-col" : "flex-col sm:flex-row",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          "relative block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
          view === "grid" ? "w-full" : "w-full sm:w-[230px] sm:shrink-0",
        )}
        aria-label={`Otevřít detail hry ${game.name}`}
      >
        <div className={cn("relative overflow-hidden bg-panel", view === "grid" ? "aspect-[231/87]" : "aspect-[231/87]")}>
          {game.headerImage ? (
            <img
              src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.appid}/header.jpg`}
              onError={(event) => {
                const image = event.currentTarget
                if (image.src !== game.headerImage && game.headerImage) image.src = game.headerImage
              }}
              alt={`Náhled hry ${game.name}`}
              loading="lazy"
              decoding="async"
              className="size-full object-cover transition-transform duration-300 motion-safe:group-hover:scale-[1.03]"
            />
          ) : (
            <div className="flex size-full items-center justify-center text-xs text-muted-foreground">
              Obrázek není dostupný
            </div>
          )}
          {game.discountPercent>0?<span
            data-testid="discount-badge"
            aria-label={`Sleva ${game.discountPercent} %`}
            className="numeric absolute left-2 top-2 z-10 inline-flex items-center rounded-md border border-primary/70 bg-primary px-2.5 py-1 text-sm font-extrabold leading-none text-primary-foreground shadow-lg"
          >
            −{game.discountPercent} %
          </span>:<span className="absolute left-2 top-2 rounded-md border border-border bg-background/85 px-2 py-1 text-[11px] font-medium text-muted-foreground">Bez slevy</span>}
        </div>
      </button>

      <div className={cn("flex flex-1 flex-col gap-2 p-3", view === "list" && "sm:py-2.5")}>
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={onOpen}
            className="text-left font-display text-sm font-semibold leading-tight hover:text-primary focus-visible:outline-none focus-visible:underline"
          >
            {game.name}
          </button>
          <MatchPill score={match.score} />
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="truncate" title={allGenres || "Žánr nezjištěn"}>{genreText}</span>
          {game.reviewPercent !== null ? (
            <span className="inline-flex items-center gap-1">
              <ThumbsUp className="size-3" />
              Hodnocení <span className="numeric text-foreground/90">{game.reviewPercent} %</span>
              {game.reviewCount ? (
                <span className="text-muted-foreground/70">
                  ({formatNumber(game.reviewCount)})
                </span>
              ) : null}
            </span>
          ) : (
            <span>Hodnocení není dostupné</span>
          )}
          {typeof game.metacriticScore === "number" ? (
            <span className="numeric font-medium text-primary" title="Metacritic hodnocení kritiků">
              Metacritic {game.metacriticScore}/100
            </span>
          ) : null}
        </div>

        <div className="mt-auto flex items-end justify-between gap-2 pt-1">
          <div className="w-28 shrink-0 text-left leading-tight">
            <div className="numeric text-sm font-semibold text-foreground">
              <PriceDisplay cents={game.priceFinal} currency={game.currency} className="w-full items-start text-left numeric text-sm font-semibold text-foreground" fallbackText={game.priceFinalText} />
            </div>
            {game.priceInitial !== null || game.priceInitialText ? (
              <div className="numeric text-[11px] text-muted-foreground line-through">
                <PriceDisplay cents={game.priceInitial} currency={game.currency} className="w-full items-start text-left" fallbackText={game.priceInitialText} />
              </div>
            ) : null}
          </div>

          <div className="flex items-center gap-1">
            <button type="button" data-testid="dismiss-game" onClick={()=>toggleDisliked(game.appid)}
              aria-label={`Nedoporučovat ${game.name}`} title="Tohle mi už nedoporučuj"
              className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-secondary/60 text-muted-foreground hover:text-foreground">
              <EyeOff className="size-4"/>
            </button>
            <button
              type="button"
              onClick={onToggleWatch}
              aria-pressed={watched}
              aria-label={watched ? "Odebrat ze seznamu přání" : "Přidat do seznamu přání"}
              title={watched ? "Odebrat ze seznamu přání" : "Přidat do seznamu přání"}
              className={cn(
                "inline-flex size-8 items-center justify-center rounded-md border transition-colors",
                watched
                  ? "border-primary/50 bg-primary/15 text-primary"
                  : "border-border bg-secondary/60 text-muted-foreground hover:text-foreground",
              )}
            >
              <Heart className={cn("size-4", watched && "fill-current")} />
            </button>
            <a
              href={game.steamUrl}
              target="_blank"
              rel="noreferrer noopener"
              aria-label={`Otevřít ${game.name} na Steamu`}
              title="Otevřít na Steamu"
              className="inline-flex size-8 items-center justify-center rounded-md border border-border bg-secondary/60 text-muted-foreground transition-colors hover:text-foreground"
            >
              <ExternalLink className="size-4" />
            </a>
          </div>
        </div>
      </div>
    </article>
  )
}

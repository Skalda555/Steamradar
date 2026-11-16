import { useEffect, useRef } from "react"
import { ExternalLink, Heart, Info, Loader2, ThumbsUp, X, EyeOff } from "lucide-react"
import {PriceHistoryPanel} from "./price-history-panel"
import {GGDealsPricePanel} from "./ggdeals-price-panel"
import {useUserData} from "../lib/user-store"
import { formatDateTime, formatNumber, formatPlatforms } from "../lib/format"
import { PriceDisplay } from "./price-display"
import type { MatchResult } from "../lib/match"
import type { Game } from "../lib/types"
import { cn } from "../lib/utils"

type Props = {
  game: Game | null
  match: MatchResult | null
  watched: boolean
  enriching: boolean
  onClose: () => void
  onToggleWatch: () => void
}

export function GameDetailDialog({
  game,
  match,
  watched,
  enriching,
  onClose,
  onToggleWatch,
}: Props) {
  const closeRef = useRef<HTMLButtonElement>(null)
  const {toggleDisliked} = useUserData()

  useEffect(() => {
    if (!game) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose()
    }
    document.addEventListener("keydown", onKey)
    closeRef.current?.focus()
    const previous = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = previous
    }
  }, [game, onClose])

  if (!game) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-background/80 p-3 backdrop-blur-sm sm:p-6"
      role="presentation"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="game-detail-title"
        data-testid="game-detail"
        className="relative my-auto w-full max-w-4xl overflow-hidden rounded-xl border border-border bg-card shadow-2xl"
      >
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Zavřít detail hry"
          className="absolute right-3 top-3 z-10 inline-flex size-8 items-center justify-center rounded-md border border-border/70 bg-background/80 text-muted-foreground transition-colors hover:text-foreground"
        >
          <X className="size-4" />
        </button>

        <div className="relative aspect-[460/215] w-full bg-panel">
          {game.headerImage ? (
            <img
              src={game.headerImage}
              alt={`Náhled hry ${game.name}`}
              className="size-full object-cover"
            />
          ) : null}
          <div className="absolute inset-0 bg-gradient-to-t from-card via-card/40 to-transparent" />
          <div className="absolute bottom-0 left-0 right-0 p-4 sm:p-5">
            <h2 id="game-detail-title" className="font-display text-xl font-bold sm:text-2xl">
              {game.name}
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              {game.genreLabels.length > 0 ? game.genreLabels.join(" · ") : "Žánr zatím nezjištěn"}
            </p>
          </div>
        </div>

        <div className="grid gap-5 p-4 sm:p-5 md:grid-cols-[1.4fr_1fr]">
          <div className="space-y-4">
            {game.shortDescription ? (
              <p className="text-sm leading-relaxed text-muted-foreground">{game.shortDescription}</p>
            ) : enriching ? (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Načítám popis ze Steamu…
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Popis není dostupný. Steam pro tuto hru nevrátil metadata.
              </p>
            )}

            {game.tags.length > 0 ? (
              <div>
                <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Tagy ze Steamu
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {game.tags.slice(0, 14).map((tag) => (
                    <span
                      key={tag}
                      className="rounded border border-border bg-secondary/60 px-1.5 py-0.5 text-[11px] text-foreground/80"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            <dl className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <dt className="text-muted-foreground">Datum vydání</dt>
                <dd>{game.releaseDateText ?? "neuvedeno"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Platformy</dt>
                <dd>{formatPlatforms(game.platforms)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Vývojář</dt>
                <dd>{game.developers.length > 0 ? game.developers.join(", ") : "neuvedeno"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Vydavatel</dt>
                <dd>{game.publishers.length > 0 ? game.publishers.join(", ") : "neuvedeno"}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Recenze na Steamu</dt>
                <dd>
                  {game.reviewPercent !== null
                    ? `${game.reviewPercent} % z ${formatNumber(game.reviewCount)} recenzí`
                    : "Hodnocení není dostupné"}
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Cenová historie</dt>
                <dd>Neukládá se (Live Search).</dd>
              </div>
            </dl>
            <div className="mt-3"><PriceHistoryPanel appid={game.appid} current={game.priceFinal} currency={game.currency}/></div>
            <button type="button" onClick={()=>{toggleDisliked(game.appid);onClose()}}
              className="mt-2 inline-flex items-center gap-2 rounded border border-border px-3 py-2 text-xs text-muted-foreground hover:text-foreground">
              <EyeOff className="size-4"/> Tohle mi už nedoporučuj
            </button>
          </div>

          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-panel p-3">
              <div className="flex items-baseline justify-between gap-2">
                <PriceDisplay cents={game.priceFinal} currency={game.currency} fallbackText={game.priceFinalText} className="numeric text-2xl font-semibold text-primary" />
                <span className="numeric rounded bg-primary/15 px-1.5 py-0.5 text-xs font-bold text-primary">
                  −{game.discountPercent} %
                </span>
              </div>
              {game.priceInitial !== null || game.priceInitialText ? (
                <div className="numeric mt-0.5 text-xs text-muted-foreground line-through">
                  Původně <PriceDisplay cents={game.priceInitial} currency={game.currency} fallbackText={game.priceInitialText} />
                </div>
              ) : null}
              <div className="mt-1 text-[11px] text-muted-foreground">
                Cena a měna přímo ze Steamu ({game.currency ?? "neuvedeno"}). Ověřeno{" "}
                {formatDateTime(game.lastSeenAt)}.
              </div>
            </div>

            <GGDealsPricePanel key={game.appid} appid={game.appid}
              steamPriceCents={game.priceFinal} steamCurrency={game.currency}/>

            <div className="rounded-lg border border-border bg-panel p-3">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold">Doporučení</h3>
                <span
                  className={cn(
                    "numeric rounded px-1.5 py-0.5 text-sm font-bold",
                    match?.score !== null && match?.score !== undefined && match.score >= 70 ? "bg-positive/15 text-positive" : "bg-primary/15 text-primary",
                  )}
                >
                  {match?.score === null ? "—" : match?.score ?? 0}{match?.score === null ? "" : "/100"}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">
                Spolehlivost: {match?.confidence ?? "Nízká"}
              </p>
              <p className="mt-2 text-xs leading-relaxed text-foreground/85">{match?.summary}</p>

              {match?.score !== null && match ? (
                <div className="mt-3 space-y-1.5">
                  {(
                    [
                      ["Žánry", match.breakdown.genre, 30],
                      ["Hratelnost", match.breakdown.gameplay, 25],
                      ["Hodnocení", match.breakdown.review, 20],
                      ["Preference", match.breakdown.preference, 15],
                      ["Cena", match.breakdown.price, 10],
                    ] as const
                  ).map(([label, value, max]) => (
                    <div key={label} className="flex items-center gap-2 text-[11px]">
                      <span className="w-20 shrink-0 text-muted-foreground">{label}</span>
                      <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-secondary">
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${Math.max(0, Math.min(100, (value / max) * 100))}%` }}
                        />
                      </span>
                      <span className="numeric w-9 text-right text-foreground/80">
                        {value.toFixed(1)}
                      </span>
                    </div>
                  ))}
                  {match.breakdown.penalties !== 0 ? (
                    <div className="flex items-center justify-between text-[11px] text-destructive">
                      <span>Penalty za negativní preference</span>
                      <span className="numeric">{match.breakdown.penalties}</span>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {match && match.positives.length > 0 ? (
                <p className="mt-2 text-[11px] text-positive">
                  Sedí: {match.positives.join(", ")}
                </p>
              ) : null}
              {match && match.drawbacks.length > 0 ? (
                <p className="mt-1 text-[11px] text-warning">
                  Možné nevýhody: {match.drawbacks.join(", ")}
                </p>
              ) : null}
              {match && match.unknown.length > 0 ? (
                <p className="mt-1 flex items-start gap-1 text-[11px] text-muted-foreground">
                  <Info className="mt-0.5 size-3 shrink-0" />
                  Neověřeno: {match.unknown.join(", ")}
                </p>
              ) : null}
            </div>

            <div className="flex flex-col gap-2">
              <a
                href={game.steamUrl}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex h-9 items-center justify-center gap-2 rounded-md bg-primary px-3 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90"
              >
                <ExternalLink className="size-4" /> Otevřít na Steamu
              </a>
              <button
                type="button"
                onClick={onToggleWatch}
                aria-pressed={watched}
                className={cn(
                  "inline-flex h-9 items-center justify-center gap-2 rounded-md border px-3 text-sm font-medium transition-colors",
                  watched
                    ? "border-primary/50 bg-primary/15 text-primary"
                    : "border-border bg-secondary/60 text-foreground hover:bg-secondary",
                )}
              >
                <Heart className={cn("size-4", watched && "fill-current")} />
                {watched ? "Odebrat ze seznamu přání" : "Přidat do seznamu přání"}
              </button>
              <p className="flex items-center gap-1 text-[11px] text-muted-foreground">
                <ThumbsUp className="size-3" />
                {game.enrichedAt
                  ? `Metadata obohacena ${formatDateTime(game.enrichedAt)}`
                  : "Metadata ze Steamu se právě načítají."}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

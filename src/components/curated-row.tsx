import { ArrowRight } from "lucide-react"
import type { ScoredGame } from "../lib/filtering"
import { useGameDetail } from "../lib/detail-context"
import { useUserData } from "../lib/user-store"
import { GameCard } from "./game-card"

type Props = {
  title: string
  description: string
  items: ScoredGame[]
  limit?: number
  onShowAll?: () => void
}

export function CuratedRow({ title, description, items, limit = 3, onShowAll }: Props) {
  const { openGame } = useGameDetail()
  const { state, toggleWatchlist } = useUserData()
  const watched = new Set(state.watchlist.map((item) => item.appid))
  const visible = items.slice(0, limit)

  if (visible.length === 0) return null

  return (
    <section className="space-y-2">
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-semibold">{title}</h2>
          <p className="text-[11px] text-muted-foreground">{description}</p>
        </div>
        {onShowAll ? (
          <button
            type="button"
            onClick={onShowAll}
            className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-primary hover:underline"
          >
            Zobrazit vše <ArrowRight className="size-3" />
          </button>
        ) : null}
      </div>
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map(({ game, match }) => (
          <GameCard
            key={game.appid}
            game={game}
            match={match}
            watched={watched.has(game.appid)}
            view="grid"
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
    </section>
  )
}

import { BadgePercent, Flame, Sparkles, Tag } from "lucide-react"
import { formatNumber } from "../lib/format"
import type { ScoredGame } from "../lib/filtering"
import type { SyncStatus } from "../lib/types"

export function StatsRow({
  items,
  status,
  loading,
  steamTotalCount = null,
}: {
  items: ScoredGame[]
  status: SyncStatus | undefined
  loading: boolean
  steamTotalCount?: number | null
}) {
  const averageDiscount =
    items.length === 0
      ? 0
      : Math.round(items.reduce((sum, item) => sum + item.game.discountPercent, 0) / items.length)
  const highMatch = items.filter((item) => item.match.score >= 70).length
  const currentDeals = items.filter((item) => item.game.discountPercent > 0).length

  const cards = [
    {
      label: "Hry v aktuálním výběru",
      value: loading ? "…" : formatNumber(items.length),
      icon: Tag,
      hint: "jen načtené a vyfiltrované hry",
    },
    {
      label: "Průměrná sleva",
      value: loading ? "…" : `${averageDiscount} %`,
      icon: BadgePercent,
      hint: "z aktuálních cen Steamu",
    },
    {
      label: "Hry s vysokou shodou",
      value: loading ? "…" : formatNumber(highMatch),
      icon: Sparkles,
      hint: "shoda 70+ jen z dostupných metadat",
    },
    {
      label: "Hry ve slevě",
      value: loading ? "…" : formatNumber(currentDeals),
      icon: Flame,
      hint: "pouze z načtených stránek, bez historie",
    },
  ]

  const current = status?.storedGames ?? 0
  const enriched = status?.enrichedGames ?? 0

  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-lg border border-border/80 bg-panel p-3"
            data-testid="stat-card"
          >
            <div className="flex items-center justify-between text-muted-foreground">
              <span className="text-[11px] uppercase tracking-wide">{card.label}</span>
              <card.icon className="size-4" />
            </div>
            <div className="numeric mt-1 text-2xl font-semibold text-foreground">{card.value}</div>
            <div className="text-[11px] text-muted-foreground">{card.hint}</div>
          </div>
        ))}
      </div>

      <p className="text-[11px] leading-relaxed text-muted-foreground" data-testid="coverage-note">
        <span className="font-medium text-foreground/80">Aktuální výsledky:</span>{" "}
        {formatNumber(current)} her v paměti prohlížeče, detailnější metadata u {formatNumber(enriched)} her.
        {steamTotalCount!==null?` Steam aktuálně uvádí přibližně ${formatNumber(steamTotalCount)} zlevněných položek včetně DLC a balíčků.`:""}
        {" "}Statistiky výše se vztahují jen k načteným a vyfiltrovaným hrám, ne k celému Steamu.
        Výsledky neukládáme do databáze a aktualizují se pouze na požádání.
      </p>
    </div>
  )
}

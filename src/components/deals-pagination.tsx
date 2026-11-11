import { Loader2 } from "lucide-react"
import { useCatalog } from "../lib/use-catalog"
import { formatNumber, formatRelative } from "../lib/format"

/** Displays the cache state after the full SQLite snapshot has been read. */
export function DealsPagination() {
  const { mode, status, loadingMore } = useCatalog()
  if (mode !== "deals") return null
  const active = status.active
  const lastSuccess = status.lastSuccessAt
  const refreshing = Boolean(active)

  return <section className="space-y-2 rounded-lg border border-border bg-panel p-3" data-testid="steam-pagination">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-sm text-foreground" data-testid="steam-count-note">
        <strong>{formatNumber(status.coverage?.games ?? status.storedGames)} her</strong> v lokálním katalogu
        {status.products ? <> · {formatNumber(status.products)} zlevněných Steam položek včetně DLC a balíčků</> : null}.
      </p>
      <span className="text-[11px] text-muted-foreground" data-testid="catalog-age">
        {lastSuccess ? `Katalog aktualizován ${formatRelative(lastSuccess)}` : "Katalog zatím nebyl naplněn"}
      </span>
    </div>
    {status.stale ? <p role="status" data-testid="catalog-stale" className="text-xs text-warning">
      {refreshing ? "Zobrazuji poslední kompletní katalog; běží obnova." : "Katalog je zastaralý; obnovení proběhne při dalším požadavku."}
    </p> : null}
    {refreshing ? <p role="status" data-testid="catalog-refresh-progress" className="flex items-center gap-2 text-xs text-muted-foreground">
      <Loader2 className="size-3.5 animate-spin" /> Obnova: {active?.pages ?? 0} stran, {formatNumber(active?.steamItems ?? 0)} / {formatNumber(active?.totalAvailable ?? status.totalAvailable ?? 0)} položek.
    </p> : null}
    {status.state?.lastError && status.stale && !refreshing ? <p role="alert" className="text-xs text-destructive">
      Obnova se nezdařila. Ponechán poslední kompletní katalog: {status.state.lastError}
    </p> : null}
    <p className="text-[11px] text-muted-foreground">
      Filtry, řazení a statistiky se počítají nad celým snapshotem SQLite. Katalog se obnovuje při požadavku po 24 hodinách; ceny GG.deals se do cache neukládají.
    </p>
    {loadingMore ? <p className="text-xs text-muted-foreground">Načítám…</p> : null}
  </section>
}

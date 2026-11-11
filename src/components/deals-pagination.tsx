import {Loader2} from "lucide-react"
import {useCatalog} from "../lib/use-catalog"
import {formatNumber} from "../lib/format"
import {DEALS_BATCH_SIZE} from "../lib/steam-deals-pagination"

/** Steam Store total_count includes all on-sale listings (and may include DLC/bundles).
 * Never present it as the number of base games fetched or analyzed.
 */
export function DealsPagination(){
  const {mode,status,steamTotalCount,nextDealsStart,loadMoreDeals,loadingMore,syncError}=useCatalog()
  if(mode!=="deals")return null
  const loaded=status.storedGames
  return <div className="space-y-2 rounded-lg border border-border bg-panel p-3" data-testid="steam-pagination">
    <p className="text-sm text-foreground" data-testid="steam-count-note">
      <strong>Načteno {formatNumber(loaded)} her</strong>
      {steamTotalCount!==null?<> z přibližně <strong>{formatNumber(steamTotalCount)} zlevněných položek</strong> v katalogu Steamu (včetně DLC a balíčků)</>:" z dostupného výběru Steamu"}.
    </p>
    <p className="text-[11px] text-muted-foreground">
      Po kliknutí se načte až 500 dalších položek. Statistiky a filtry hodnotí jen již načtené hry.
      Další stránky se stahují pouze po kliknutí, bez ukládání do databáze.
    </p>
    {syncError?<p role="alert" className="text-xs text-destructive">{syncError}</p>:null}
    {nextDealsStart!==null?<button type="button" data-testid="steam-load-next" onClick={()=>void loadMoreDeals()}
      disabled={loadingMore}
      className="inline-flex items-center gap-2 rounded-md border border-primary/60 bg-primary/10 px-4 py-2 text-sm font-semibold text-primary disabled:opacity-50">
      {loadingMore?<Loader2 className="size-4 animate-spin"/>:null}
      {loadingMore?"Načítám další nabídky…":`Načíst až ${DEALS_BATCH_SIZE} dalších položek ze Steamu`}
    </button>:<p className="text-xs text-muted-foreground" data-testid="steam-pages-complete">
      Další stránka výsledků není dostupná.
    </p>}
  </div>
}

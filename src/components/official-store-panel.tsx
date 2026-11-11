import {OFFICIAL_SHOPS} from "../lib/official-shops"
import {ExternalLink} from "lucide-react"
export function OfficialStorePanel(){
  return <section className="space-y-3 rounded-xl border border-border bg-panel p-4" data-testid="official-stores">
    <div>
      <h2 className="font-display text-base font-semibold">Autorizované obchody</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Vedle tržišť klíčů připravujeme porovnání s obchody, které získávají hry od vydavatelů a oficiálních distributorů.
        Žádné ceny se nezobrazí bez schváleného produktového feedu a potvrzené edice i regionu.
      </p>
    </div>
    <div className="grid gap-2 md:grid-cols-3">
      {OFFICIAL_SHOPS.map(shop=><div key={shop.id} className="rounded-lg border border-border/80 p-3" data-testid={"official-"+shop.id}>
          <div className="flex items-start justify-between gap-2">
            <strong className="text-sm">{shop.name}</strong>
            <span className="text-[10px] text-muted-foreground">
              Čeká na partnerství
            </span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{shop.access}</p>
          <a href={shop.url} target="_blank" rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline">
            Informace o spolupráci <ExternalLink className="size-3"/>
          </a>
        </div>)}
    </div>
    <p className="text-[11px] text-muted-foreground">Přístupy k affiliate katalogům podléhají schválení. Nejde o aktuální nabídky, dokud není prodejce připojený.</p>
  </section>
}

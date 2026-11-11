import {useQuery} from "convex/react"
import {api} from "../../convex/_generated/api"
import {OFFICIAL_SHOPS} from "../lib/official-shops"
import {ExternalLink} from "lucide-react"
export function OfficialStorePanel(){
  const data=useQuery(api.official_stores.pilot)
  return <section className="space-y-3 rounded-xl border border-border bg-panel p-4" data-testid="official-stores">
    <div>
      <h2 className="font-display text-base font-semibold">Autorizované obchody</h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Vedle tržišť klíčů připravujeme porovnání s obchody, které získávají hry od vydavatelů a oficiálních distributorů.
        Žádné ceny se nezobrazí bez schváleného produktového feedu a potvrzené edice i regionu.
      </p>
    </div>
    <div className="grid gap-2 md:grid-cols-3">
      {OFFICIAL_SHOPS.map(shop=>{
        const count=data?.providers.find(p=>p.provider===shop.id)?.quotes??0
        return <div key={shop.id} className="rounded-lg border border-border/80 p-3" data-testid={"official-"+shop.id}>
          <div className="flex items-start justify-between gap-2">
            <strong className="text-sm">{shop.name}</strong>
            <span className={count?"text-[10px] text-primary":"text-[10px] text-muted-foreground"}>
              {count?count+" ověřených cen":"Čeká na partnerství"}
            </span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{shop.access}</p>
          <a href={shop.url} target="_blank" rel="noopener noreferrer"
            className="mt-2 inline-flex items-center gap-1 text-xs text-primary hover:underline">
            Informace o spolupráci <ExternalLink className="size-3"/>
          </a>
          {data?.quotes.filter(q=>q.provider===shop.id).slice(0,5).map(q=>
            <a href={q.productUrl} target="_blank" rel="noopener noreferrer" key={q.appid}
              className="mt-2 block text-[11px] text-foreground hover:text-primary">
              {q.title}: {(q.priceCents/100).toLocaleString("cs-CZ",{style:"currency",currency:"EUR"})}
              <span className="ml-1 text-muted-foreground">({q.region})</span>
            </a>)}
        </div>
      })}
    </div>
    <p className="text-[11px] text-muted-foreground">Přístupy k affiliate katalogům podléhají schválení. Nejde o aktuální nabídky, dokud není prodejce připojený.</p>
  </section>
}

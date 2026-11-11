import {useAction} from "convex/react"
import {useCallback,useState,type FormEvent} from "react"
import {Search,Loader2,ArrowUpRight,X} from "lucide-react"
import {api} from "../../convex/_generated/api"
import {PROVIDERS,PROVIDER_META,type MarketplaceQuote} from "../lib/marketplace-pilot"
import type {VerifiedStoreResult} from "../lib/steam-lookup"

type LookupResponse={term:string;items:VerifiedStoreResult[];searchedAt:number}
function money(cents:number|null):string {
  if(cents===null)return "Cena nedostupná"
  return new Intl.NumberFormat("cs-CZ",{style:"currency",currency:"EUR"}).format(cents/100)
}
export function SteamLookupPanel({quotes}:{quotes:MarketplaceQuote[]}){
  const lookup=useAction(api.steam_lookup.search)
  const [term,setTerm]=useState("")
  const [result,setResult]=useState<LookupResponse|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<string|null>(null)

  const submit=useCallback(async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault()
    const q=term.trim()
    if(q.length<2 || q.length>60){setError("Zadejte 2 až 60 znaků názvu hry.");return}
    setBusy(true);setError(null);setResult(null)
    try{
      const next=await lookup({term:q})
      setResult(next)
    }catch{
      setError("Steam vyhledávání momentálně neodpovídá. Zkuste požadavek opakovat.")
    }finally{setBusy(false)}
  },[lookup,term])

  return <section className="rounded-xl border border-border bg-panel p-4" aria-label="Vyhledat libovolnou hru na Steamu">
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 className="font-display text-base font-semibold">Najít hru mimo slevy</h2>
        <p className="mt-1 text-xs text-muted-foreground">Vyhledejte libovolnou základní hru na Steamu, i když není ve slevě. Ceny pro region ČR.</p>
      </div>
      <span className="rounded border border-primary/30 px-2 py-1 text-[10px] font-medium text-primary">Aktuální Steam cena</span>
    </div>
    <form className="mt-3 flex gap-2" onSubmit={submit}>
      <div className="relative min-w-0 flex-1">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"/>
        <input data-testid="steam-any-search" type="search" minLength={2} maxLength={60}
          className="h-9 w-full rounded-md border border-border bg-background pl-9 pr-2 text-sm focus-visible:border-primary focus-visible:outline-none"
          value={term} onChange={e=>setTerm(e.target.value)}
          placeholder="Např. Baldur's Gate 3, Half-Life 2…"
          aria-label="Vyhledat libovolnou hru na Steamu"/>
      </div>
      <button data-testid="steam-any-submit" type="submit" disabled={busy || term.trim().length<2}
        className="inline-flex h-9 items-center gap-2 rounded-md border border-primary/60 bg-primary/15 px-3 text-sm font-medium text-primary hover:bg-primary/20 disabled:opacity-40">
        {busy?<Loader2 className="size-4 animate-spin"/>:<Search className="size-4"/>}
        {busy?"Hledám…":"Vyhledat"}
      </button>
    </form>
    {error?<p role="alert" className="mt-3 text-xs text-destructive">{error}</p>:null}
    {result?<div data-testid="steam-any-results" className="mt-4 space-y-2">
      <div className="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
        <span>{result.items.length} základních her pro „{result.term}“</span>
        <button className="inline-flex items-center gap-1 text-primary hover:underline" type="button"
          onClick={()=>{setResult(null);setTerm("");setError(null)}}><X className="size-3"/> Zrušit hledání</button>
      </div>
      {result.items.length? <div className="overflow-x-auto rounded-md border border-border">
        <table className="w-full min-w-[730px] text-left text-xs">
          <thead className="bg-secondary/40 text-muted-foreground"><tr>
            <th className="px-3 py-2 font-medium">Nalezená hra</th>
            <th className="px-3 py-2 text-right font-medium">Steam (ČR)</th>
            {PROVIDERS.map(p=><th key={p} className="px-3 py-2 text-right font-medium">{PROVIDER_META[p].label}</th>)}
          </tr></thead>
          <tbody>{result.items.map(game=><tr key={game.appid} data-testid="steam-any-game" className="border-t border-border/50">
            <td className="px-3 py-3">
              <a href={game.steamUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-start gap-1 font-semibold text-foreground hover:text-primary">
                {game.name}<ArrowUpRight className="mt-0.5 size-3 shrink-0"/>
              </a>
              <div className="mt-1 text-[10px] text-muted-foreground">App ID {game.appid} · {game.discountPercent>0?"sleva "+game.discountPercent+" %":"bez slevy"}</div>
            </td>
            <td className="whitespace-nowrap px-3 py-3 text-right font-semibold">{game.currency==="EUR"?money(game.priceFinal):"Cena nedostupná"}</td>
            {PROVIDERS.map(p=>{
              const quote=quotes.find(q=>q.appid===game.appid && q.provider===p)
              return <td className="whitespace-nowrap px-3 py-3 text-right" key={p}>
                {quote?
                  <div><span className="font-semibold text-primary">{money(quote.priceCents)}</span>
                    <div className="mt-1 text-[10px] text-muted-foreground">{quote.region} · ověřený Steam klíč</div>
                    {quote.productUrl?<a target="_blank" rel="noopener noreferrer" href={quote.productUrl} className="text-[10px] text-primary hover:underline">Otevřít nabídku</a>:null}
                  </div>
                  :<span className="text-muted-foreground" title="Bez ověřené nabídky">—</span>}
              </td>
            })}
          </tr>)}</tbody>
        </table>
      </div>:<p className="rounded border border-border/70 p-3 text-xs text-muted-foreground">Nenašla se žádná ověřená základní hra. Zkuste jiný název.</p>}
      <p className="text-[11px] leading-5 text-muted-foreground">Steam cenu načítáme až po stisknutí Vyhledat. Externí ceny nejsou v tuto chvíli k dispozici bez schváleného přístupu HRK/G2A/Kinguin. Pro hry mimo původní pilot je navíc potřeba ověřené párování produktu u prodejce. Neověřené nabídky nezobrazujeme.</p>
    </div>:null}
  </section>
}

import {useAction} from "convex/react"
import {useEffect,useRef,useState} from "react"
import {ExternalLink,Loader2,Tag} from "lucide-react"
import {api} from "../../convex/_generated/api"
import type {GGDealsPrice} from "../../convex/ggdeals_parse"

type LookupResult={
  appid:number
  region:"eu"
  checkedAt:number
  price:GGDealsPrice|null
  source:"GG.deals"
}
function money(value:number|null,currency:string):string{
  if(value===null)return "Nedostupná"
  try{return new Intl.NumberFormat("cs-CZ",{style:"currency",currency}).format(value/100)}
  catch{return (value/100).toFixed(2)+" "+currency}
}
export function GGDealsPricePanel({
  appid,steamPriceCents=null,steamCurrency=null,autoLoad=false,
}:{
  appid:number
  autoLoad?:boolean
  steamPriceCents?:number|null
  steamCurrency?:string|null
}){
  const lookup=useAction(api.ggdeals.lookup)
  const [result,setResult]=useState<LookupResult|null>(null)
  const [loading,setLoading]=useState(false)
  const [error,setError]=useState<string|null>(null)
  const requested=useRef<number|null>(null)

  useEffect(()=>{setResult(null);setError(null);setLoading(false)},[appid])
  // Only an explicit click on Porovnat opens the dialog. Fetch once for that click.
  useEffect(()=>{
    if(!autoLoad||requested.current===appid)return
    requested.current=appid
    void load()
  },[autoLoad,appid])
  const shown=result?.appid===appid?result:null
  const prices=shown?.price
  const priceSourceUrl=prices?.url??`https://gg.deals/steam/app/${appid}/`

  async function load(){
    if(loading)return
    setError(null);setLoading(true)
    try{setResult(await lookup({appid}))}
    catch{
      // Convex may prepend internal request details to action errors; do not display them or any secrets.
      setError("Ceny GG.deals zatím nelze načíst. Potvrďte e-mail v GG.deals a zkuste to znovu; pokud chyba trvá, server může blokovat spojení s API.")
    }
    finally{setLoading(false)}
  }

  return <section className="space-y-3 rounded-lg border border-border bg-panel p-4" data-testid="ggdeals-panel">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="flex items-center gap-2 font-display text-sm font-semibold">
          <Tag className="size-4 text-primary"/> Ceny z GG.deals
        </h3>
        <p className="mt-0.5 text-[11px] text-muted-foreground">
          Nejnižší ceny obchodů a keyshopů · region EU · pouze na požádání
        </p>
      </div>
      <button type="button" data-testid="ggdeals-lookup" disabled={loading} onClick={()=>void load()}
        className="inline-flex items-center gap-2 rounded-md border border-primary/50 bg-primary/10 px-3 py-2 text-xs font-semibold text-primary disabled:opacity-50">
        {loading?<Loader2 className="size-3.5 animate-spin"/>:<Tag className="size-3.5"/>}
        {loading?"Načítám cenu…":shown?"Obnovit ceny":"Porovnat ceny"}
      </button>
    </div>
    {error?<p role="alert" className="text-xs text-destructive" data-testid="ggdeals-error">{error}</p>:null}
    {shown&&!prices?<p className="text-xs text-muted-foreground">GG.deals pro tuto hru aktuálně nemá cenová data.</p>:null}
    {prices?<div className="space-y-3" data-testid="ggdeals-prices">
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="rounded-md border border-border bg-background/50 p-3">
          <div className="text-[11px] text-muted-foreground">Nejnižší cena · oficiální obchody</div>
          <div className="numeric mt-1 text-lg font-semibold">{money(prices.currentRetailCents,prices.currency)}</div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            Historické minimum: {money(prices.historicalRetailCents,prices.currency)}
          </div>
        </div>
        <div className="rounded-md border border-primary/30 bg-primary/5 p-3">
          <div className="text-[11px] text-muted-foreground">Nejnižší cena · keyshopy</div>
          <div className="numeric mt-1 text-lg font-semibold text-primary" data-testid="ggdeals-keyshop-price">
            {money(prices.currentKeyshopsCents,prices.currency)}
          </div>
          <div className="mt-1 text-[11px] text-muted-foreground">
            Historické minimum: {money(prices.historicalKeyshopsCents,prices.currency)}
          </div>
        </div>
      </div>
      {steamPriceCents!==null && steamCurrency===prices.currency &&
        prices.currentKeyshopsCents!==null && prices.currentKeyshopsCents<steamPriceCents?
        <p className="text-xs text-muted-foreground">
          Rozdíl oproti současné ceně Steamu: {money(steamPriceCents-prices.currentKeyshopsCents,prices.currency)}.
          Nejde o zaručenou úsporu po poplatcích.
        </p>:null}
      <p className="text-[11px] text-muted-foreground">
        Aktualizováno {new Date(shown!.checkedAt).toLocaleString("cs-CZ")}. GG.deals uvádí
        agregované nejnižší ceny, nikoli jednotlivé prodejce. Region EU neznamená
        potvrzení aktivace v ČR, shodné edice ani konečné ceny včetně poplatků.
      </p>
    </div>:null}
    <a href={priceSourceUrl} target="_blank" rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline">
      Otevřít aktuální ceny přímo na GG.deals <ExternalLink className="size-3.5"/>
    </a>
    <p className="text-[10px] text-muted-foreground">
      GG.deals je nezávislé srovnání cen. U každé nabídky si ověřte obchod, region aktivace,
      edici, způsob doručení a případné poplatky.
    </p>
  </section>
}

import {createFileRoute} from "@tanstack/react-router"
import {useAction} from "convex/react"
import {useCallback,useEffect,useState,type FormEvent} from "react"
import {ExternalLink,Loader2,Search,ShieldAlert} from "lucide-react"
import {api} from "../../convex/_generated/api"
import {GGDealsCompareDialog} from "../components/ggdeals-compare-dialog"
import type {VerifiedStoreResult} from "../lib/steam-lookup"
import {FALLBACK_FEATURED,type FeaturedGame} from "../lib/featured-games"
import siteMetadata from "../metadata.json"

const page=siteMetadata["/ceny-klicu"]
export const Route=createFileRoute("/_app/ceny-klicu")({
  head:()=>({meta:[
    {title:page.title},{name:"description",content:page.description},
    {property:"og:title",content:page.title},
  ]}),
  component:KeyPricePage,
})
function money(cents:number|null,currency:string|null){
  if(cents===null||currency===null)return "Cena nedostupná"
  try{return new Intl.NumberFormat("cs-CZ",{style:"currency",currency}).format(cents/100)}
  catch{return (cents/100).toFixed(2)+" "+currency}
}
type SearchResult={term:string;items:VerifiedStoreResult[];searchedAt:number}

function KeyPricePage(){
  const search=useAction(api.steam_lookup.search)
  const featuredLive=useAction(api.featured_games.featured)
  const [featuredGames,setFeaturedGames]=useState<FeaturedGame[]>(FALLBACK_FEATURED)
  const [featuredLoading,setFeaturedLoading]=useState(true)
  const [featuredError,setFeaturedError]=useState<string|null>(null)
  const [featuredFetchedAt,setFeaturedFetchedAt]=useState<number|null>(null)
  const [selectedFeatured,setSelectedFeatured]=useState<FeaturedGame|null>(null)
  const [query,setQuery]=useState("")
  const [result,setResult]=useState<SearchResult|null>(null)
  const [selected,setSelected]=useState<VerifiedStoreResult|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<string|null>(null)

  const refreshFeatured=useCallback(async()=>{
    setFeaturedLoading(true);setFeaturedError(null)
    try{
      const data=await featuredLive({})
      const mapped=new Map<number,FeaturedGame>(data.games.map(game=>[game.appid,game] as [number,FeaturedGame]))
      setFeaturedGames(FALLBACK_FEATURED.map(fallback=>mapped.get(fallback.appid)??fallback))
      setFeaturedFetchedAt(data.fetchedAt)
    }catch{
      setFeaturedError("Steam teď nevrací aktuální ceny. Seznam her zůstává dostupný.")
    }finally{setFeaturedLoading(false)}
  },[featuredLive])
  useEffect(()=>{void refreshFeatured()},[refreshFeatured])

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const term=query.trim()
    if(term.length<2||term.length>60){setError("Zadejte 2 až 60 znaků názvu hry.");return}
    if(busy)return
    setBusy(true);setError(null);setResult(null);setSelected(null)
    try{setResult(await search({term}))}
    catch(e){setError(e instanceof Error?e.message:"Steam momentálně neodpovídá.")}
    finally{setBusy(false)}
  }
  return <div className="space-y-5 pb-8">
    <header className="radar-grid rounded-xl border border-border/80 p-5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
        Původní výběr 20 her · Live Search · GG.deals
      </p>
      <h1 className="mt-1 font-display text-2xl font-bold">Porovnání cen her a klíčů</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-muted-foreground">
        Vyhledejte hru na Steamu a porovnejte její aktuální cenu s nejnižší cenou
        v oficiálních obchodech a keyshopech podle GG.deals. Bez automatických scanů
        a bez ukládání cen či her do databáze.
      </p>
      <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
        <span className="rounded border border-border bg-panel px-2 py-1">Steam · ČR</span>
        <span className="rounded border border-border bg-panel px-2 py-1">GG.deals · region EU</span>
        <span className="rounded border border-border bg-panel px-2 py-1">Jeden cenový dotaz na vybranou hru</span>
      </div>
    </header>

    <section className="space-y-3" aria-label="Přehled vybraných her" data-testid="featured-games-section">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold">Porovnání vybraných her ({featuredGames.length})</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Původních 20 her. Aktuální ceny načtené přímo ze Steamu, bez databáze.
            {featuredFetchedAt?" · Naposledy "+new Date(featuredFetchedAt).toLocaleString("cs-CZ"):""}
          </p>
        </div>
        <button type="button" onClick={()=>void refreshFeatured()} disabled={featuredLoading}
          data-testid="refresh-featured"
          className="inline-flex items-center gap-2 rounded-md border border-primary/40 px-3 py-2 text-xs font-medium text-primary disabled:opacity-50">
          {featuredLoading?<Loader2 className="size-3.5 animate-spin"/>:null}
          {featuredLoading?"Načítám ceny…":"Obnovit ceny Steamu"}
        </button>
      </div>
      {featuredError?<p role="status" className="text-xs text-muted-foreground">{featuredError}</p>:null}
      <div className="overflow-x-auto rounded-xl border border-border bg-panel" data-testid="featured-games-table">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead className="border-b border-border bg-secondary/30 text-muted-foreground">
            <tr>
              <th className="px-3 py-3 font-medium">Hra</th>
              <th className="px-3 py-3 text-right font-medium">Steam</th>
              <th className="px-3 py-3 text-right font-medium">HRK / G2A / Kinguin</th>
              <th className="px-3 py-3 text-right font-medium">GG.deals</th>
            </tr>
          </thead>
          <tbody>
            {featuredGames.map(game=><tr key={game.appid} data-testid="key-pilot-game"
              className="border-b border-border/50 last:border-b-0">
              <td className="px-3 py-3">
                <a href={game.steamUrl} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary">
                  {game.name}<ExternalLink className="size-3 shrink-0"/>
                </a>
                <div className="mt-0.5 text-[10px] text-muted-foreground">Steam App ID {game.appid}</div>
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right">
                <span className="font-semibold">{money(game.priceFinal,game.currency)}</span>
                {game.priceFinal!==null&&game.discountPercent>0?
                  <div className="text-[10px] text-primary">−{game.discountPercent} %</div>:null}
              </td>
              <td className="px-3 py-3 text-right text-muted-foreground" title="Bez aktuálně ověřených samostatných cenových feedů">—</td>
              <td className="px-3 py-3 text-right">
                <button type="button" data-testid="ggdeals-featured-select"
                  onClick={()=>{setSelectedFeatured(game);setSelected(null)}}
                  className="rounded-md border border-primary/50 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10">
                  {selectedFeatured?.appid===game.appid?"Vybráno":"Porovnat"}
                </button>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">
        HRK, G2A a Kinguin nemají připojené ověřené cenové feedy, proto neukazujeme odhady.
        GG.deals nabízí souhrnné ceny na vyžádání.
      </p>
    </section>

    <section className="rounded-xl border border-border bg-panel p-4 space-y-3" aria-label="Najít hru a porovnat ceny">
      <h2 className="font-display text-base font-semibold">Vyhledat hru</h2>
      <form onSubmit={e=>void submit(e)} className="flex flex-wrap items-center gap-2">
        <input type="search" value={query} onChange={e=>setQuery(e.target.value)}
          placeholder="Např. Baldur's Gate 3…" aria-label="Název hry"
          minLength={2} maxLength={60} data-testid="ggdeals-steam-search"
          className="h-10 min-w-[200px] flex-1 rounded-md border border-border bg-background px-3 text-sm"/>
        <button type="submit" data-testid="ggdeals-search-submit" disabled={busy||query.trim().length<2}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-primary/60 bg-primary/15 px-4 text-sm font-semibold text-primary disabled:opacity-50">
          {busy?<Loader2 className="size-4 animate-spin"/>:<Search className="size-4"/>}
          {busy?"Hledám…":"Vyhledat"}
        </button>
      </form>
      {error?<p role="alert" className="text-sm text-destructive">{error}</p>:null}
      {result?<div data-testid="ggdeals-search-results" className="space-y-2">
        <p className="text-xs text-muted-foreground">
          {result.items.length} základních her pro „{result.term}“. Vyberte přesnou edici.
        </p>
        {result.items.length===0?<p className="text-sm text-muted-foreground">Nic jsme nenašli. Zkuste jiný název.</p>:null}
        {result.items.map(game=><div key={game.appid}
          className={`flex flex-wrap items-center justify-between gap-3 rounded-md border p-3 ${selected?.appid===game.appid?"border-primary/60":"border-border/60"}`}>
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {game.image?<img src={game.image} alt="" className="h-10 w-[100px] shrink-0 rounded object-cover"/>:null}
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">{game.name}</div>
              <div className="mt-1 text-xs text-muted-foreground">
                Steam {money(game.priceFinal,game.currency)}
                {game.discountPercent>0?` · sleva ${game.discountPercent} %`:""}
              </div>
            </div>
          </div>
          <button type="button" data-testid="ggdeals-select-game" onClick={()=>{setSelected(game);setSelectedFeatured(null)}}
            className="rounded-md border border-primary/60 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/10">
            {selected?.appid===game.appid?"Vybráno":"Porovnat cenu"}
          </button>
        </div>)}
      </div>:null}
    </section>

    <GGDealsCompareDialog
      key={selectedFeatured?.appid??selected?.appid??"closed"}
      game={selectedFeatured??(selected?{
        appid:selected.appid,name:selected.name,priceFinal:selected.priceFinal,currency:selected.currency,
      }:null)}
      onClose={()=>{setSelectedFeatured(null);setSelected(null)}}
    />

    <aside className="space-y-2 rounded-xl border border-border bg-panel/70 p-4 text-xs text-muted-foreground">
      <div className="flex items-center gap-2 font-semibold text-foreground"><ShieldAlert className="size-4"/> Na co si dát pozor</div>
      <p>
        Bezplatné API GG.deals poskytuje souhrnné nejnižší ceny, nikoli nabídky konkrétních
        keyshopů. Před nákupem ověřte region aktivace, edici hry, způsob doručení
        a poplatky. Region EU sám o sobě nezaručuje aktivaci v ČR.
      </p>
      <a href="https://gg.deals/" target="_blank" rel="noopener noreferrer"
        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline">
        Zdroj cen GG.deals <ExternalLink className="size-3"/>
      </a>
    </aside>
  </div>
}

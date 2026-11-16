import {createFileRoute} from "@tanstack/react-router"
import {useCallback,useEffect,useMemo,useRef,useState,type FormEvent} from "react"
import {ExternalLink,Loader2,Search,ShieldAlert} from "lucide-react"
import type {GGDealsLookupResult} from "../lib/ggdeals"
import type {VerifiedStoreResult} from "../lib/steam-lookup"
import type {FeaturedGame} from "../lib/featured-games"
import {localApiPost} from "../lib/local-api"
import {useUserData} from "../lib/user-store"
import {useGameDetail} from "../lib/detail-context"
import {fromStoreResult} from "../lib/live-game-mapping"
import siteMetadata from "../metadata.json"
import {PriceDisplay} from "../components/price-display"

const page=siteMetadata["/ceny-klicu"]
export const Route=createFileRoute("/_app/ceny-klicu")({
  head:()=>({meta:[
    {title:page.title},{name:"description",content:page.description},
    {property:"og:title",content:page.title},
  ]}),
  component:KeyPricePage,
})
type SearchResult={term:string;items:VerifiedStoreResult[];searchedAt:number}
type KeyPriceState={loading?:boolean;result?:GGDealsLookupResult;error?:string}

export function KeyPricePage(){
  const {state:userState,ready:userDataReady}=useUserData()
  const {openGame}=useGameDetail()
  const wishlistItems=useMemo(()=>userState.watchlist.filter(item=>Number.isSafeInteger(item.appid)&&item.appid>0&&typeof item.name==="string"&&item.name.trim()),[userState.watchlist])
  const [steamGames,setSteamGames]=useState<Record<number,FeaturedGame>>({})
  const [featuredLoading,setFeaturedLoading]=useState(true)
  const [featuredError,setFeaturedError]=useState<string|null>(null)
  const [featuredFetchedAt,setFeaturedFetchedAt]=useState<number|null>(null)
  const [keyPrices,setKeyPrices]=useState<Record<number,KeyPriceState>>({})
  const [bulkLoading,setBulkLoading]=useState(false)
  const [bulkProgress,setBulkProgress]=useState(0)
  const [bulkSummary,setBulkSummary]=useState<string|null>(null)
  const bulkInProgress=useRef(false)
  const priceRequests=useRef(new Map<number,Promise<boolean>>())
  const [query,setQuery]=useState("")
  const [result,setResult]=useState<SearchResult|null>(null)
  const [selected,setSelected]=useState<VerifiedStoreResult|null>(null)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState<string|null>(null)
  const refreshFeatured=useCallback(async()=>{
    if(!wishlistItems.length){setSteamGames({});setFeaturedFetchedAt(null);setFeaturedError(null);setFeaturedLoading(false);return}
    setFeaturedLoading(true);setFeaturedError(null)
    try{
      const next:Record<number,FeaturedGame>={}
      let fetchedAt:number|null=null
      for(let offset=0;offset<wishlistItems.length;offset+=20){
        const data=await localApiPost<{items:{appid:number;name:string;details:{headerImage:string|null;priceFinal:number|null;currency:string|null;discountPercent:number|null}|null}[];fetchedAt:number}>(
          "/api/steam/wishlist-prices",{items:wishlistItems.slice(offset,offset+20).map(({appid,name})=>({appid,name}))},
        )
        fetchedAt=data.fetchedAt
        for(const item of data.items)next[item.appid]={
          appid:item.appid,name:item.name,steamUrl:`https://store.steampowered.com/app/${item.appid}/`,
          priceFinal:item.details?.priceFinal??null,
          currency:item.details?.currency??null,
          discountPercent:item.details?.discountPercent??0,
        }
      }
      setSteamGames(next)
      setFeaturedFetchedAt(fetchedAt)
    }catch(error){
      setFeaturedError(error instanceof Error?error.message:"Steam teď nevrací aktuální ceny. Hry ze seznamu přání zůstávají zobrazené.")
    }finally{setFeaturedLoading(false)}
  },[wishlistItems])
  useEffect(()=>{if(userDataReady)void refreshFeatured()},[userDataReady,refreshFeatured])
  const featuredGames:FeaturedGame[]=wishlistItems.map(item=>steamGames[item.appid]??({
    appid:item.appid,name:item.name,steamUrl:`https://store.steampowered.com/app/${item.appid}/`,
    priceFinal:null,currency:null,discountPercent:0,
  }))

  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault()
    const term=query.trim()
    if(term.length<2||term.length>60){setError("Zadejte 2 až 60 znaků názvu hry.");return}
    if(busy)return
    setBusy(true);setError(null);setResult(null);setSelected(null)
    try{setResult(await localApiPost<SearchResult>("/api/steam/search",{term}))}
    catch(e){setError(e instanceof Error?e.message:"Steam momentálně neodpovídá.")}
    finally{setBusy(false)}
  }
  function loadGameKeyPrices(game:{appid:number}):Promise<boolean>{
    const existing=priceRequests.current.get(game.appid)
    if(existing)return existing
    setKeyPrices(current=>({...current,[game.appid]:{loading:true}}))
    const request=(async()=>{
      try{
        const result=await localApiPost<GGDealsLookupResult>("/api/ggdeals/lookup",{appid:game.appid})
        setKeyPrices(current=>({...current,[game.appid]:{result}}))
        return true
      }catch(error){
        setKeyPrices(current=>({...current,[game.appid]:{error:error instanceof Error?error.message:"Ceny GG.deals nelze načíst."}}))
        return false
      }finally{priceRequests.current.delete(game.appid)}
    })()
    priceRequests.current.set(game.appid,request)
    return request
  }
  async function refreshAllKeyPrices(){
    if(bulkInProgress.current)return
    bulkInProgress.current=true
    setBulkLoading(true);setBulkProgress(0);setBulkSummary(null)
    let failures=0
    try{
      for(let index=0;index<featuredGames.length;index++){
        if(!await loadGameKeyPrices(featuredGames[index]))failures++
        setBulkProgress(index+1)
        if(index<featuredGames.length-1)await new Promise(resolve=>setTimeout(resolve,500))
      }
      setBulkSummary(failures?`Hotovo: ${featuredGames.length-failures}/${featuredGames.length} her načteno; ${failures} chyb.`:`Hotovo: ceny načteny pro všech ${featuredGames.length} her.`)
    }finally{
      bulkInProgress.current=false
      setBulkLoading(false)
    }
  }
  function renderKeyPrices(appid:number,compact=false){
    const state=keyPrices[appid]
    if(!state)return null
    if(state.loading)return <span className="inline-flex items-center gap-1 text-muted-foreground"><Loader2 className="size-3 animate-spin"/> Načítám…</span>
    if(state.error)return <span role="alert" className="text-destructive">{state.error}</span>
    const price=state.result?.price
    if(!price)return <span className="text-muted-foreground">GG.deals cenu nemá</span>
    return <div className={compact?"space-y-1 text-[11px]":"space-y-1 text-xs"} data-testid={`ggdeals-row-prices-${appid}`}>
      <div><span className="text-muted-foreground">Obchody: </span><strong><PriceDisplay cents={price.currentRetailCents} currency={price.currency} fallbackText="Cena nedostupná" /></strong></div>
      <div><span className="text-muted-foreground">Keyshopy: </span><strong className="text-primary"><PriceDisplay cents={price.currentKeyshopsCents} currency={price.currency} fallbackText="Cena nedostupná" /></strong></div>
      <div className="text-[10px] text-muted-foreground">GG.deals · {new Date(state.result!.checkedAt).toLocaleTimeString("cs-CZ")}</div>
    </div>
  }
  return <div className="space-y-5 pb-8">
    <header className="radar-grid rounded-xl border border-border/80 p-5">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
        Seznam přání · GG.deals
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
              <button type="button" onClick={()=>openGame(fromStoreResult(game,result.searchedAt))}
                aria-label={`Otevřít detail hry ${game.name}`}
                className="truncate text-left text-sm font-semibold hover:text-primary">{game.name}</button>
              <div className="mt-1 text-xs text-muted-foreground">
                Steam <PriceDisplay cents={game.priceFinal} currency={game.currency} fallbackText="Cena nedostupná" />
                {game.discountPercent>0?` · sleva ${game.discountPercent} %`:""}
              </div>
            </div>
          </div>
          <button type="button" data-testid={`load-search-key-price-${game.appid}`}
            disabled={bulkLoading||Boolean(keyPrices[game.appid]?.loading)}
            onClick={()=>{setSelected(game);void loadGameKeyPrices(game)}}
            className="rounded-md border border-primary/60 px-3 py-2 text-xs font-semibold text-primary hover:bg-primary/10">
            {keyPrices[game.appid]?.loading?"Načítám…":keyPrices[game.appid]?.result?"Obnovit cenu":"Načíst cenu"}
          </button>
          {selected?.appid===game.appid?renderKeyPrices(game.appid,true):null}
        </div>)}
      </div>:null}
    </section>

    <section className="space-y-3" aria-label="Přehled vybraných her" data-testid="featured-games-section">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-base font-semibold">Hry ze seznamu přání ({featuredGames.length})</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            Ceny načtené ze Steamu na požádání, bez ukládání do databáze.
            {featuredFetchedAt?" · Naposledy "+new Date(featuredFetchedAt).toLocaleString("cs-CZ"):""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={()=>void refreshFeatured()} disabled={featuredLoading||featuredGames.length===0}
            data-testid="refresh-featured"
            className="inline-flex items-center gap-2 rounded-md border border-primary/40 px-3 py-2 text-xs font-medium text-primary disabled:opacity-50">
            {featuredLoading?<Loader2 className="size-3.5 animate-spin"/>:null}
            {featuredLoading?"Načítám ceny…":"Obnovit ceny Steamu"}
          </button>
          <button type="button" data-testid="load-all-key-prices"
            disabled={bulkLoading||featuredGames.length===0}
            onClick={()=>void refreshAllKeyPrices()}
            className="inline-flex items-center gap-2 rounded-md border border-primary bg-primary px-3 py-2 text-xs font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40">
            {bulkLoading?<Loader2 className="size-3.5 animate-spin"/>:null}
            {bulkLoading?`Načítám ceny ${bulkProgress}/${featuredGames.length}…`:"Načíst ceny do sloupce"}
          </button>
        </div>
      </div>
      {featuredError?<p role="status" className="text-xs text-muted-foreground">{featuredError}</p>:null}
      {bulkSummary?<p role="status" data-testid="bulk-key-prices-status" className="text-xs text-muted-foreground">{bulkSummary}</p>:null}
      <div className="overflow-x-auto rounded-xl border border-border bg-panel" data-testid="featured-games-table">
        <table className="w-full min-w-[760px] border-collapse text-left text-xs">
          <thead className="border-b border-border bg-secondary/30 text-muted-foreground">
            <tr>
              <th className="px-3 py-3 font-medium">Hra</th>
              <th className="px-3 py-3 text-right font-medium">Steam</th>
              <th className="px-3 py-3 text-right font-medium">GG.deals · obchody / keyshopy</th>
              <th className="px-3 py-3 text-right font-medium">GG.deals</th>
            </tr>
          </thead>
          <tbody>
            {featuredGames.length===0?<tr><td colSpan={4} className="px-3 py-8 text-center text-sm text-muted-foreground">
              Seznam přání je prázdný. Přidejte do něj hry a jejich ceny se zobrazí zde.
            </td></tr>:featuredGames.map(game=><tr key={game.appid} data-testid="key-pilot-game"
              className="border-b border-border/50 last:border-b-0">
              <td className="px-3 py-3">
                <a href={game.steamUrl} target="_blank" rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 font-medium text-foreground hover:text-primary">
                  {game.name}<ExternalLink className="size-3 shrink-0"/>
                </a>
                <div className="mt-0.5 text-[10px] text-muted-foreground">Steam App ID {game.appid}</div>
              </td>
              <td className="whitespace-nowrap px-3 py-3 text-right">
                <span className="font-semibold"><PriceDisplay cents={game.priceFinal} currency={game.currency} fallbackText="Cena nedostupná" /></span>
                {game.priceFinal!==null&&game.discountPercent>0?
                  <div className="text-[10px] text-primary">−{game.discountPercent} %</div>:null}
              </td>
              <td className="px-3 py-3 text-right" data-testid={`keyshop-price-cell-${game.appid}`}>
                {renderKeyPrices(game.appid,true)??<span className="text-muted-foreground">—</span>}
              </td>
              <td className="px-3 py-3 text-right">
                <button type="button" data-testid={`load-key-price-${game.appid}`}
                  disabled={bulkLoading||Boolean(keyPrices[game.appid]?.loading)}
                  onClick={()=>{setSelected(null);void loadGameKeyPrices(game)}}
                  className="rounded-md border border-primary/50 px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 disabled:opacity-50">
                  {keyPrices[game.appid]?.loading?"Načítám…":keyPrices[game.appid]?.result?"Obnovit cenu":"Načíst cenu"}
                </button>
              </td>
            </tr>)}
          </tbody>
        </table>
      </div>
      <p className="text-[11px] text-muted-foreground">
        GG.deals uvádí souhrnné minimum obchodů a keyshopů, nikoli samostatnou cenu HRK, G2A nebo Kinguin.
        Vyberte hru a přidejte ceny; výsledek se zobrazí přímo v jejím řádku.
      </p>
    </section>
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

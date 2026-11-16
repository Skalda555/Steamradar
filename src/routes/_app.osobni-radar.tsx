import {createFileRoute,Link} from "@tanstack/react-router"
import {useDeferredValue,useEffect,useMemo,useState} from "react"
import {Bell,Check,Library,EyeOff,ExternalLink,RefreshCw,ShieldCheck,Gem,Plus} from "lucide-react"
import {useCatalog} from "../lib/use-catalog"
import {useUserData} from "../lib/user-store"
import {isHiddenGem,isRadarMatch,radarFreshMatches,radarScore} from "../lib/personal-radar"
import {getSteamToken,clearSteamToken,steamLoginUrl,getRememberedSteamId,rememberSteamId} from "../lib/steam-session"
import {localApiJson,localApiPost} from "../lib/local-api"
import {localApiUrl,mapCatalogRows} from "../lib/local-catalog"
import type {Game} from "../lib/types"

export const Route=createFileRoute("/_app/osobni-radar")({component:PersonalRadarPage,
  head:()=>({meta:[{title:"Osobní radar, skryté klenoty a Steam knihovna | SteamRadar"}]})})

function RadarThreshold({label,suffix,value,onChange,testId}:{label:string;suffix:string;value:number;onChange:(value:number)=>void;testId:string}){
  const [draft,setDraft]=useState(String(value))
  useEffect(()=>setDraft(String(value)),[value])
  function commit(){
    if(draft.trim()===""){setDraft(String(value));return}
    const parsed=Number(draft)
    if(!Number.isFinite(parsed)){setDraft(String(value));return}
    const next=Math.max(0,Math.min(100,Math.round(parsed)))
    setDraft(String(next))
    if(next!==value)onChange(next)
  }
  return <div className="space-y-1.5 text-xs">
    <div className="flex items-center justify-between gap-2">
      <span>{label}: <strong>{value}{suffix}</strong></span>
      <input type="number" min={0} max={100} step={1} value={draft} aria-label={`${label} – číselná hodnota`}
        onChange={event=>setDraft(event.target.value)} onBlur={commit}
        onKeyDown={event=>{if(event.key==="Enter")event.currentTarget.blur()}}
        className="h-8 w-20 appearance-none rounded border border-border bg-background px-2 text-right text-sm text-foreground [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"/>
    </div>
    <input type="range" min={0} max={100} step={1} value={value} aria-label={label} data-testid={testId}
      onChange={event=>onChange(Number(event.target.value))} className="w-full accent-[hsl(var(--primary))]"/>
  </div>
}

function RadarYear({label,value,onChange}:{label:string;value:number|null;onChange:(value:number|null)=>void}){
  const [draft,setDraft]=useState(value===null?"":String(value))
  useEffect(()=>setDraft(value===null?"":String(value)),[value])
  function commit(){
    if(draft.trim()===""){setDraft("");if(value!==null)onChange(null);return}
    const year=Number(draft)
    if(!Number.isInteger(year)||year<1900||year>2100){setDraft(value===null?"":String(value));return}
    setDraft(String(year))
    if(year!==value)onChange(year)
  }
  return <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
    {label}
    <input type="number" min={1900} max={2100} step={1} value={draft} placeholder="—" aria-label={`Rok vydání ${label.toLowerCase()}`}
      onChange={event=>setDraft(event.target.value)} onBlur={commit} onKeyDown={event=>{if(event.key==="Enter")event.currentTarget.blur()}}
      className="h-8 w-20 appearance-none rounded border border-border bg-background px-2 text-right text-sm text-foreground [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"/>
  </label>
}

function PersonalRadarPage(){
  const {games,gamesLoading,watchlistGames}=useCatalog({includeLowReview:true})
  const {state,updateRadar,toggleDisliked,toggleWatchlist,setOwnedGames,clearOwnedGames}=useUserData()
  const deferredRadar=useDeferredValue(state.radar)
  const [ownedInput,setOwnedInput]=useState("")
  const [libraryLoading,setLibraryLoading]=useState(false)
  const [libraryMessage,setLibraryMessage]=useState("")
  const [hideOwned,setHideOwned]=useState(true)
  const [steamId,setSteamId]=useState<string|null>(null)
  const [rememberedId,setRememberedId]=useState<string|null>(null)
  const [authLoading,setAuthLoading]=useState(true)
  const [steamWishlistIds,setSteamWishlistIds]=useState<number[]>([])
  const [wishlistStatus,setWishlistStatus]=useState("Steam wishlist není načtený.")
  const [unsaleGames,setUnsaleGames]=useState<Game[]>([])
  const [scan,setScan]=useState<{running:boolean;scanned:number;total:number|null;error:string|null;complete:boolean;unverified:number}>({running:false,scanned:0,total:null,error:null,complete:false,unverified:0})
  const [scanAttempt,setScanAttempt]=useState(0)
  const [visibleCount,setVisibleCount]=useState(24)
  const [restartError,setRestartError]=useState<string|null>(null)
  useEffect(()=>{
    if(state.radar.minDiscount!==0)return
    let active=true
    const controller=new AbortController()
    setVisibleCount(24)
    setScan({running:true,scanned:0,total:null,error:null,complete:false,unverified:0})
    void (async()=>{
      const saved=new Map<number,Game>()
      const loadSavedCache=async()=>{
        const loaded=new Map<number,Game>()
        let after=0
        let cachedScan:{nextStart:number;total:number|null;unverified:number;complete:boolean}|null=null
        for(;;){
          const response=await fetch(localApiUrl(`/api/radar/cache?after=${after}&limit=5000`),{signal:controller.signal,cache:"no-store",headers:{Accept:"application/json"}})
          const page=await response.json()
          if(!response.ok)throw new Error(response.status===404?"Běží starší verze API. Ukončete aplikaci, spusťte ji znovu příkazem npm run dev a otevřete adresu z terminálu.":page?.error||"Uložený radar není dostupný.")
          if(!Array.isArray(page.items)||!Number.isSafeInteger(page.total)||!page.scan)throw new Error("Uložený radar vrátil neplatná data.")
          if(!active)return null
          for(const game of mapCatalogRows(page.items))loaded.set(game.appid,game)
          cachedScan=page.scan
          if(page.items.length<5000)break
          const last=page.items.at(-1)?.appid
          if(!Number.isSafeInteger(last)||last<=after)throw new Error("Uložené výsledky nejsou úplné.")
          after=last
        }
        return cachedScan?{games:loaded,scan:cachedScan}:null
      }
      try{
        const initial=await loadSavedCache()
        if(!active||!initial)return
        for(const [appid,game] of initial.games)saved.set(appid,game)
        let scanState=initial.scan
        let appliedStart=Math.max(-100,scanState.nextStart-100)
        setUnsaleGames([...saved.values()])
        if(!scanState.complete){
          const response=await fetch(localApiUrl("/api/radar/scan/start"),{method:"POST",signal:controller.signal,headers:{Accept:"application/json"}})
          const page=await response.json()
          if(!response.ok)throw new Error(page?.error||"Server nemohl spustit hledání na Steamu.")
          if(!page.scan)throw new Error("Server vrátil neplatný stav hledání.")
          scanState=page.scan
        }
        while(active&&!scanState.complete){
          const response=await fetch(localApiUrl(`/api/radar/scan/status?afterStart=${appliedStart}`),{signal:controller.signal,cache:"no-store",headers:{Accept:"application/json"}})
          const page=await response.json()
          if(!response.ok)throw new Error(page?.error||"Server nevrátil průběh hledání.")
          if(!page.scan||!Array.isArray(page.latestPages))throw new Error("Server vrátil neplatný stav hledání.")
          if(!active)return
          const changes=page.latestPages as {start:number;items:unknown[];removedIds:number[]}[]
          let missedPages=changes.length>0&&changes[0].start>appliedStart+100
          if(!missedPages){
            for(const change of changes){
              if(!Number.isSafeInteger(change.start)||!Array.isArray(change.items)||!Array.isArray(change.removedIds))throw new Error("Server vrátil neplatnou stránku radaru.")
              if(change.start<=appliedStart)continue
              if(change.start!==appliedStart+100){missedPages=true;break}
              for(const id of change.removedIds)saved.delete(id)
              for(const game of mapCatalogRows(change.items))saved.set(game.appid,game)
              appliedStart=change.start
            }
            if(!missedPages&&changes.length>0)setUnsaleGames([...saved.values()])
          }
          if(missedPages){
            const refreshed=await loadSavedCache()
            if(!active||!refreshed)return
            saved.clear()
            for(const [appid,game] of refreshed.games)saved.set(appid,game)
            setUnsaleGames([...saved.values()])
            appliedStart=Math.max(-100,refreshed.scan.nextStart-100)
            if(refreshed.scan.nextStart>page.scan.nextStart)scanState=refreshed.scan
          }
          scanState=scanState.nextStart>page.scan.nextStart?scanState:page.scan
          setScan({running:Boolean(page.running),scanned:Math.min(scanState.nextStart,scanState.total??scanState.nextStart),total:scanState.total,error:null,complete:scanState.complete,unverified:scanState.unverified})
          if(page.error){
            setScan({running:false,scanned:Math.min(scanState.nextStart,scanState.total??scanState.nextStart),total:scanState.total,error:page.error,complete:false,unverified:scanState.unverified})
            return
          }
          if(!page.running&&!scanState.complete){
            const resume=await fetch(localApiUrl("/api/radar/scan/start"),{method:"POST",signal:controller.signal,headers:{Accept:"application/json"}})
            const resumed=await resume.json()
            if(!resume.ok)throw new Error(resumed?.error||"Server nemohl pokračovat v hledání na Steamu.")
            if(resumed.scan)scanState=resumed.scan
          }
          if(!scanState.complete)await new Promise(resolve=>setTimeout(resolve,4000))
        }
        if(active&&scanState.complete){
          const final=await loadSavedCache()
          if(active&&final){
            saved.clear()
            for(const [appid,game] of final.games)saved.set(appid,game)
            setUnsaleGames([...saved.values()])
            scanState=final.scan
          }
          if(active)setScan({running:false,scanned:Math.min(scanState.nextStart,scanState.total??scanState.nextStart),total:scanState.total,error:null,complete:scanState.complete,unverified:scanState.unverified})
        }
      }catch(error){
        if(active)setScan(current=>({...current,running:false,error:error instanceof Error?error.message:"Hledání se nezdařilo.",complete:false}))
      }
    })()
    return()=>{active=false;controller.abort()}
  },[state.radar.minDiscount,scanAttempt])
  async function restartRadarScan(){
    setRestartError(null)
    try{await localApiPost("/api/radar/scan/restart");setScanAttempt(value=>value+1)}
    catch(error){setRestartError(error instanceof Error?error.message:"Nové hry se nepodařilo zkontrolovat.")}
  }
  useEffect(()=>{
    let active=true
    setRememberedId(getRememberedSteamId())
    // OpenID has returned to this route: consume and erase the session fragment.
    const token=getSteamToken()
    void localApiJson<{steamId:string;fixed?:boolean}>("/steam/me",token??undefined).then(data=>{
      if(active){rememberSteamId(data.steamId);setRememberedId(data.steamId);setSteamId(data.steamId);setLibraryMessage("")}
    }).catch(()=>{
      if(active){clearSteamToken();setSteamId(null);setLibraryMessage("Relace Steam vypršela. Přihlaste se znovu.")}
    }).finally(()=>{if(active)setAuthLoading(false)})
    return()=>{active=false}
  },[])
  useEffect(()=>{
    if(!steamId){setSteamWishlistIds([]);return}
    const token=getSteamToken()
    if(!token)return
    let active=true
    setWishlistStatus("Načítám Steam wishlist…")
    void localApiJson<{items:{appid:number}[];limited:boolean;total:number}>("/steam/wishlist",token)
      .then(data=>{if(active){setSteamWishlistIds(data.items.map(item=>item.appid));setWishlistStatus(data.limited?`Steam wishlist je omezen na ${data.items.length} z ${data.total} her.`:`Steam wishlist načten: ${data.items.length} her.`)}})
      .catch(()=>{if(active){setSteamWishlistIds([]);setWishlistStatus("Steam wishlist se nepodařilo načíst; radar používá místní seznam přání.")}})
    return()=>{active=false}
  },[steamId])
  const wishlistIds=useMemo(()=>new Set([...state.watchlist.map(item=>item.appid),...steamWishlistIds]),[state.watchlist,steamWishlistIds])
  const wishlistEvidence=useMemo(()=>{
    const byId=new Map([...games,...watchlistGames].filter(game=>wishlistIds.has(game.appid)&&(game.tags.length>0||game.genres.length>0)).map(game=>[game.appid,game]))
    return [...byId.values()]
  },[games,watchlistGames,wishlistIds])
  const hidden=new Set(state.dislikedAppids)
  const owned=new Set(state.ownedGames.map(g=>g.appid))
  const excluded=new Set([...state.dislikedAppids,...(hideOwned?state.ownedGames.map(g=>g.appid):[])])
  const radarGames=state.radar.minDiscount===0?unsaleGames:games
  const scoredGames=useMemo(()=>radarGames.map(game=>({game,score:radarScore(game,state.profile,wishlistEvidence)}))
    .sort((a,b)=>(b.score.score??-1)-(a.score.score??-1)),[radarGames,state.profile,wishlistEvidence])
  const gems=useMemo(()=>scoredGames.filter(({game,score})=>!excluded.has(game.appid)&&isHiddenGem(game,state.profile,deferredRadar,wishlistEvidence,score))
    .map(({game})=>game),[scoredGames,state.profile,deferredRadar,state.dislikedAppids,state.ownedGames,hideOwned,wishlistEvidence])
  const matched=useMemo(()=>scoredGames.filter(({game,score})=>!excluded.has(game.appid)&&isRadarMatch(game,state.profile,deferredRadar,wishlistEvidence,score))
    .map(({game})=>game),[scoredGames,state.profile,deferredRadar,state.dislikedAppids,state.ownedGames,hideOwned,wishlistEvidence])
  const unseen=useMemo(()=>radarFreshMatches(games,state.profile,state.radar,state.ownedGames.map(g=>g.appid),state.dislikedAppids,wishlistEvidence),
    [games,state.profile,state.radar,state.ownedGames,state.dislikedAppids,wishlistEvidence])
  const addOwned=()=>{
    const ids=[...new Set((ownedInput.match(/\d{2,10}/g)||[]).map(Number)
      .filter(n=>Number.isSafeInteger(n)&&n>0))].slice(0,1000)
    if(!ids.length){setLibraryMessage("Zadejte platné Steam App ID nebo odkaz typu steampowered.com/app/123.");return}
    setOwnedGames([...state.ownedGames,...ids.map(appid=>({appid,playtimeMinutes:0}))])
    setOwnedInput("");setLibraryMessage("Přidáno "+ids.length+" her do místní knihovny.")
  }
  const importSteam=async()=>{
    const token=getSteamToken()
    setLibraryLoading(true);setLibraryMessage("")
    try{
      const data=await localApiJson<{steamId?:string;games?:{appid:number;playtimeMinutes:number}[];limited?:boolean}>("/steam/owned",token??undefined)
      if(!Array.isArray(data.games))throw new Error("Steam knihovna není dostupná")
      setOwnedGames(data.games)
      setLibraryMessage("Načteno "+data.games.length+" her z účtu "+(data.steamId??steamId??"")+"."+ (data.limited?" Zobrazen je omezený výběr.":""))
    }catch(e){setLibraryMessage(e instanceof Error?e.message:"Nepodařilo se načíst Steam knihovnu.")}
    finally{setLibraryLoading(false)}
  }
  useEffect(()=>{
    if(!steamId||getSteamToken())return
    void importSteam()
  },[steamId])
  return <div className="space-y-5 pb-8">
    <header className="radar-grid rounded-xl border border-border p-5">
      <p className="text-[11px] uppercase tracking-[0.18em] text-primary">Personalizované objevování</p>
      <h1 className="mt-1 font-display text-2xl font-bold">Osobní radar</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        Při slevě 0 % server prohledává hry bez slevy na Steamu a ukládá je do místní databáze. Hledání pokračuje i po zavření stránky. Při vyšší hodnotě radar používá místní katalog slev.
        Sledování nově vzniklých slev je vypnuté: bez ukládání historických cen by upozornění nebyla spolehlivá.
      </p>
    </header>

    <section className="rounded-xl border border-border bg-panel p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold"><Bell className="size-4 text-primary"/> Kritéria osobního radaru</h2>
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="radar-enabled" type="checkbox" checked={false}
          disabled className="accent-[hsl(var(--primary))]"/> Automatická upozornění vypnuta</label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {([{key:"minMatch",label:"Minimální shoda",suffix:"/100"},
           {key:"minReviewPercent",label:"Steam hodnocení",suffix:" %"},
           {key:"minDiscount",label:"Minimální sleva",suffix:" %"}] as const).map(x=><RadarThreshold key={x.key} label={x.label} suffix={x.suffix}
          value={state.radar[x.key]} testId={"radar-"+x.key} onChange={value=>updateRadar({[x.key]:value})}/>)}
      </div>
      <div className="flex flex-wrap items-center gap-3 border-t border-border/50 pt-3">
        <span className="text-xs font-medium">Rok vydání</span>
        <RadarYear label="Od" value={state.radar.releaseYearFrom} onChange={year=>updateRadar({releaseYearFrom:year,...(year!==null&&state.radar.releaseYearTo!==null&&year>state.radar.releaseYearTo?{releaseYearTo:year}:{})})}/>
        <RadarYear label="Do" value={state.radar.releaseYearTo} onChange={year=>updateRadar({releaseYearTo:year,...(year!==null&&state.radar.releaseYearFrom!==null&&year<state.radar.releaseYearFrom?{releaseYearFrom:year}:{})})}/>
        {state.radar.releaseYearFrom!==null||state.radar.releaseYearTo!==null?<button type="button" className="text-xs text-muted-foreground hover:text-primary" onClick={()=>updateRadar({releaseYearFrom:null,releaseYearTo:null})}>Zrušit</button>:<span className="text-[11px] text-muted-foreground">Bez omezení</span>}
      </div>
      {state.radar.releaseYearFrom!==null||state.radar.releaseYearTo!==null?<p className="text-[11px] text-muted-foreground">Zobrazují se jen hry se známým rokem vydání. U dříve uložených her bez slevy se rok doplní při další kontrole Steamu.</p>:null}
      <p className="text-[11px] text-muted-foreground">
        Tyto tři prahy přímo filtrují odpovídající hry i skryté klenoty. Klenoty navíc potřebují alespoň 25 ověřených recenzí, méně než 1 000 recenzí a nejméně 5 ověřených Steam tagů. Automatická upozornění nejsou zapnutá; scan server spustí při otevření osobního radaru.
        {" "}Aktuálně kritériím radaru odpovídá {matched.length} her.
      </p>
      <p className="text-[11px] text-muted-foreground">Radar skrývá hry s tagy nebo žánry odpovídajícími vybraným silným negativním preferencím. Hry s chybějícími tagy nelze podle nich spolehlivě vyloučit.</p>
      <p className="text-[11px] text-muted-foreground">{wishlistStatus} Z obou seznamů má dostupné žánry nebo tagy {wishlistEvidence.length} z {wishlistIds.size} unikátních her. Podobnost přidává nejvýše 10 bodů ke shodě radaru; hra sama sebe nehodnotí.</p>
      {state.radar.minDiscount===0?<div role="status" className="text-xs text-muted-foreground">
        {scan.running?`Prohledávám Steam: ${scan.scanned} z ${scan.total??"?"} položek. Výsledky přibývají postupně; úplné hledání může trvat dlouho.`:scan.error?`Hledání není dokončeno: ${scan.error}`:scan.complete?`Prohledáno ${scan.scanned} položek Steamu.`:"Připravuji hledání na Steamu…"}
        {scan.unverified>0?` U ${scan.unverified} položek Steam nepotvrdil typ hry, proto nejsou ve výsledcích.`:""}
        {scan.error?<button type="button" className="ml-2 text-primary underline" onClick={()=>setScanAttempt(value=>value+1)}>Zkusit znovu</button>:null}
        {scan.complete?<button type="button" className="ml-2 text-primary underline" onClick={()=>void restartRadarScan()}>Zkontrolovat nové hry</button>:null}
        {restartError?` ${restartError}`:""}
      </div>:null}
      {state.radar.enabled&&unseen.length>0?<div data-testid="radar-unseen" className="space-y-2 rounded-md border border-primary/30 p-3">
        <div className="flex items-center justify-between gap-2 text-sm"><strong>Nové nabídky ({unseen.length})</strong>
          <button type="button" className="text-xs text-primary hover:underline" onClick={()=>updateRadar({lastCheckedAt:Date.now()})}>Označit jako přečtené</button>
        </div>
        {unseen.slice(0,12).map(g=><a className="flex justify-between gap-2 text-xs hover:text-primary" key={g.appid}
          href={g.steamUrl} target="_blank" rel="noopener noreferrer"><span>{g.name}</span><span>−{g.discountPercent} % · Shoda {radarScore(g,state.profile,wishlistEvidence).score??"neověřena"}</span></a>)}
      </div>:null}
    </section>

    {state.radar.minDiscount===0?<section className="rounded-xl border border-border bg-panel p-4 space-y-3" aria-label="Hry bez slevy podle profilu">
      <h2 className="font-display text-base font-semibold">Hry bez slevy podle profilu ({matched.length})</h2>
      <p className="text-xs text-muted-foreground">Hry jsou řazené podle shody a splňují nastavené minimální Steam hodnocení. Uložené údaje se při návratu používají znovu a mohou být zastaralé; během kontroly se seznam postupně mění.</p>
      {matched.length?<div className="grid gap-2 sm:grid-cols-2">{matched.slice(0,visibleCount).map(g=>{
        const score=radarScore(g,state.profile,wishlistEvidence)
        return <div key={g.appid} className="flex justify-between gap-2 rounded border border-border/70 p-2 text-xs"><div>
          <a href={g.steamUrl} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-primary">{g.name} <ExternalLink className="inline size-3"/></a>
          <p className="mt-1 text-muted-foreground">{g.releaseYear??"Rok neuveden"} · Steam {g.reviewPercent} % · Shoda {score.score}/100 {score.bonus>0?`(wishlist +${score.bonus})`:""}</p>
        </div><button type="button" onClick={()=>toggleDisliked(g.appid)} className="shrink-0 text-muted-foreground hover:text-primary" aria-label={"Skrýt "+g.name}><EyeOff className="size-4"/></button></div>
      })}</div>:<p className="text-xs text-muted-foreground">{scan.running?"Hledám odpovídající hry…":"Žádná načtená hra nesplňuje zvolená kritéria."}</p>}
      {visibleCount<matched.length?<button type="button" className="rounded border border-border px-3 py-2 text-xs" onClick={()=>setVisibleCount(value=>value+24)}>Zobrazit další hry</button>:null}
    </section>:null}

    <section className="rounded-xl border border-border bg-panel p-4 space-y-3">
      <h2 className="flex items-center gap-2 font-display text-base font-semibold"><Gem className="size-4 text-primary"/> Skryté klenoty ({gems.length})</h2>
      <p className="text-xs text-muted-foreground">Kvalifikace vyžaduje ověřené Steam tagy a recenze; v úsporném Live Search režimu nemusí být všechny údaje dostupné. Pro širší doporučení použijte Nejlepší shody.</p>
      {gems.length?<div className="grid gap-2 sm:grid-cols-2">
        {gems.slice(0,12).map(g=><div className="flex justify-between items-start gap-2 rounded border border-border/70 p-2 text-xs" key={g.appid}>
          <div><a href={g.steamUrl} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-primary">{g.name} <ExternalLink className="inline size-3"/></a>
            <p className="mt-1 text-muted-foreground">{g.releaseYear??"Rok neuveden"} · {g.reviewPercent} % · {g.reviewCount} recenzí · Shoda {radarScore(g,state.profile,wishlistEvidence).score??"neověřena"} {radarScore(g,state.profile,wishlistEvidence).bonus>0?`(wishlist +${radarScore(g,state.profile,wishlistEvidence).bonus})`:""}</p></div>
          <div className="flex shrink-0 items-center gap-2">
            <button type="button" data-testid="add-gem-watchlist" aria-pressed={state.watchlist.some(item=>item.appid===g.appid)}
              onClick={()=>toggleWatchlist({appid:g.appid,name:g.name,addedAt:Date.now(),targetPrice:null,minDiscount:null,note:null})}
              className="inline-flex size-6 items-center justify-center rounded border border-border text-muted-foreground hover:border-primary/50 hover:text-primary"
              aria-label={state.watchlist.some(item=>item.appid===g.appid)?"Odebrat ze seznamu přání":"Přidat do seznamu přání"}
              title={state.watchlist.some(item=>item.appid===g.appid)?"Odebrat ze seznamu přání":"Přidat do seznamu přání"}>
              {state.watchlist.some(item=>item.appid===g.appid)?<Check className="size-3.5"/>:<Plus className="size-3.5"/>}
            </button>
            <button type="button" onClick={()=>toggleDisliked(g.appid)} className="inline-flex size-6 items-center justify-center text-muted-foreground hover:text-primary" aria-label={"Skrýt "+g.name} title="Tohle mi nedoporučuj"><EyeOff className="size-4"/></button>
          </div>
        </div>)}
      </div>:<p className="text-xs text-muted-foreground">{gamesLoading?"Načítání…":"Zatím žádná hra nesplňuje všechny podmínky. Je potřeba ověřit více tagů a recenzí."}</p>}
    </section>

    <section className="rounded-xl border border-border bg-panel p-4 space-y-3">
      <h2 className="flex items-center gap-2 font-display text-base font-semibold"><Library className="size-4 text-primary"/> Moje Steam knihovna ({state.ownedGames.length})</h2>
      <p className="text-xs text-muted-foreground">Vlastněné hry se skryjí z doporučení. Import vyžaduje přihlášení přes Steam a serverový Web API klíč; ruční přidání funguje bez něj. Seznam zůstává uložený pouze v tomto prohlížeči.</p>
      {rememberedId&&!steamId?<p className="text-xs text-muted-foreground">Zapamatovaný Steam účet: {rememberedId}. Pro obnovení knihovny se přihlaste přes Steam.</p>:null}
      <div className="flex flex-wrap gap-2">
        <button data-testid="import-owned" disabled={libraryLoading} onClick={()=>void importSteam()} className="rounded border border-primary/50 px-3 py-2 text-xs text-primary disabled:opacity-50">
          <RefreshCw className="mr-1 inline size-3"/> {libraryLoading?"Načítám…":"Načíst vlastní knihovnu ze Steamu"}
        </button>
        {authLoading?<span className="rounded border border-border px-3 py-2 text-xs text-muted-foreground">Ověřuji přihlášení…</span>
          :steamId?<span data-testid="radar-steam-connected" className="rounded border border-positive/40 px-3 py-2 text-xs text-positive">
            Steam připojen · {steamId}
          </span>
          :<a data-testid="radar-steam-login" href={steamLoginUrl("radar")}
            className="rounded border border-border px-3 py-2 text-xs hover:text-primary">
            Přihlásit přes Steam
          </a>}
        {state.ownedGames.length>0?<button onClick={clearOwnedGames} className="rounded border border-border px-3 py-2 text-xs text-muted-foreground">Smazat místní knihovnu</button>:null}
      </div>
      <div className="flex gap-2">
        <input type="text" data-testid="owned-game-input" value={ownedInput} onChange={e=>setOwnedInput(e.target.value)}
          placeholder="Steam App ID nebo URL (např. 1086940)" className="h-9 min-w-0 flex-1 rounded border border-border bg-background px-2 text-xs"/>
        <button data-testid="add-owned-game" onClick={addOwned} className="rounded border border-border px-3 text-xs hover:text-primary">Přidat</button>
      </div>
      {typeof window!=="undefined" && new URLSearchParams(window.location.search).get("steamLogin")==="failed"?
        <p role="alert" className="text-xs text-destructive">Steam přihlášení nebylo potvrzeno. Zkuste to znovu.</p>:null}
      {libraryMessage?<p role="status" className="text-xs text-muted-foreground">{libraryMessage}</p>:null}
      <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={hideOwned} onChange={e=>setHideOwned(e.target.checked)}/> Skrýt vlastněné i v náhledu radaru</label>
    </section>

    <section className="rounded-xl border border-border bg-panel p-4 space-y-2">
      <h2 className="font-display text-base font-semibold">Ignorované hry ({state.dislikedAppids.length})</h2>
      <p className="text-xs text-muted-foreground">Použijte u karty hry „Nedoporučovat“. Tady můžete skrytí kdykoliv vrátit. Nejde o automatické učení modelu.</p>
      {state.dislikedAppids.length>0?<div className="flex flex-wrap gap-2">
        {state.dislikedAppids.slice(-40).map(id=><button type="button" key={id} onClick={()=>toggleDisliked(id)}
          className="rounded border border-border px-2 py-1 text-xs hover:border-primary">
          {games.find(g=>g.appid===id)?.name??"Steam "+id} · obnovit
        </button>)}
      </div>:<p className="text-xs text-muted-foreground">Zatím nic neskrýváte.</p>}
    </section>
  </div>
}

import {createFileRoute,Link} from "@tanstack/react-router"
import {useEffect,useMemo,useState} from "react"
import {Bell,Check,Library,EyeOff,ExternalLink,RefreshCw,ShieldCheck,Gem} from "lucide-react"
import {useCatalog} from "../lib/use-catalog"
import {useUserData} from "../lib/user-store"
import {isHiddenGem,isRadarMatch,radarFreshMatches} from "../lib/personal-radar"
import {scoreGame} from "../lib/match"
import {getSteamToken,clearSteamToken,steamSiteUrl,steamLoginUrl} from "../lib/steam-session"

export const Route=createFileRoute("/_app/osobni-radar")({component:PersonalRadarPage,
  head:()=>({meta:[{title:"Osobní radar, skryté klenoty a Steam knihovna | SteamRadar"}]})})
const SITE=steamSiteUrl((import.meta as any).env)
function PersonalRadarPage(){
  const {games,gamesLoading}=useCatalog()
  const {state,updateRadar,toggleDisliked,setOwnedGames,clearOwnedGames}=useUserData()
  const [ownedInput,setOwnedInput]=useState("")
  const [libraryLoading,setLibraryLoading]=useState(false)
  const [libraryMessage,setLibraryMessage]=useState("")
  const [hideOwned,setHideOwned]=useState(true)
  const [steamId,setSteamId]=useState<string|null>(null)
  const [authLoading,setAuthLoading]=useState(true)
  useEffect(()=>{
    let active=true
    // OpenID has returned to this route: consume and erase the session fragment.
    const token=getSteamToken()
    if(!token){setAuthLoading(false);return()=>{active=false}}
    void fetch(SITE+"/steam/me",{
      headers:{Authorization:"Bearer "+token},cache:"no-store",
    }).then(async response=>{
      if(!response.ok)throw new Error("Relace Steam vypršela. Přihlaste se znovu.")
      return response.json() as Promise<{steamId:string}>
    }).then(data=>{
      if(active){setSteamId(data.steamId);setLibraryMessage("")}
    }).catch(()=>{
      if(active){clearSteamToken();setSteamId(null);setLibraryMessage("Relace Steam vypršela. Přihlaste se znovu.")}
    }).finally(()=>{if(active)setAuthLoading(false)})
    return()=>{active=false}
  },[])
  const hidden=new Set(state.dislikedAppids)
  const owned=new Set(state.ownedGames.map(g=>g.appid))
  const excluded=new Set([...state.dislikedAppids,...(hideOwned?state.ownedGames.map(g=>g.appid):[])])
  const gems=useMemo(()=>games.filter(g=>!excluded.has(g.appid)&&isHiddenGem(g,state.profile))
    .sort((a,b)=>(scoreGame(b,state.profile).score??-1)-(scoreGame(a,state.profile).score??-1)),[games,state.profile,state.dislikedAppids,state.ownedGames,hideOwned])
  const matched=useMemo(()=>games.filter(g=>!excluded.has(g.appid)&&isRadarMatch(g,state.profile,state.radar))
    .sort((a,b)=>(b.discountFirstObservedAt??0)-(a.discountFirstObservedAt??0)),[games,state.profile,state.radar,state.dislikedAppids,state.ownedGames,hideOwned])
  const unseen=useMemo(()=>radarFreshMatches(games,state.profile,state.radar,state.ownedGames.map(g=>g.appid),state.dislikedAppids),
    [games,state.profile,state.radar,state.ownedGames,state.dislikedAppids])
  const addOwned=()=>{
    const ids=[...new Set((ownedInput.match(/\d{2,10}/g)||[]).map(Number)
      .filter(n=>Number.isSafeInteger(n)&&n>0))].slice(0,1000)
    if(!ids.length){setLibraryMessage("Zadejte platné Steam App ID nebo odkaz typu steampowered.com/app/123.");return}
    setOwnedGames([...state.ownedGames,...ids.map(appid=>({appid,playtimeMinutes:0}))])
    setOwnedInput("");setLibraryMessage("Přidáno "+ids.length+" her do místní knihovny.")
  }
  const importSteam=async()=>{
    const token=getSteamToken()
    if(!token){setLibraryMessage("Nejprve se přihlaste přes Steam přímo zde v Osobním radaru.");return}
    setLibraryLoading(true);setLibraryMessage("")
    try{
      const response=await fetch(SITE+"/steam/owned",{headers:{Authorization:"Bearer "+token},cache:"no-store"})
      const data=await response.json() as {games?:{appid:number;playtimeMinutes:number}[];error?:string;limited?:boolean}
      if(!response.ok||!Array.isArray(data.games))throw new Error(data.error||"Steam knihovna není dostupná")
      setOwnedGames(data.games)
      setLibraryMessage("Načteno "+data.games.length+" her z vašeho přihlášeného Steam účtu."+ (data.limited?" Zobrazen je omezený výběr.":""))
    }catch(e){setLibraryMessage(e instanceof Error?e.message:"Nepodařilo se načíst Steam knihovnu.")}
    finally{setLibraryLoading(false)}
  }
  return <div className="space-y-5 pb-8">
    <header className="radar-grid rounded-xl border border-border p-5">
      <p className="text-[11px] uppercase tracking-[0.18em] text-primary">Personalizované objevování</p>
      <h1 className="mt-1 font-display text-2xl font-bold">Osobní radar</h1>
      <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
        Doporučení a skryté klenoty se hodnotí jen z právě načtených výsledků Steamu.
        Sledování nově vzniklých slev je vypnuté: bez ukládání historických cen by upozornění nebyla spolehlivá.
      </p>
    </header>

    <section className="rounded-xl border border-border bg-panel p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 font-display text-base font-semibold"><Bell className="size-4 text-primary"/> Automatická upozornění na slevy</h2>
        <label className="flex items-center gap-2 text-xs text-muted-foreground"><input data-testid="radar-enabled" type="checkbox" checked={false}
          disabled className="accent-[hsl(var(--primary))]"/> Vypnuto v Live Search</label>
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        {([{key:"minMatch",label:"Minimální shoda",suffix:"/100"},
           {key:"minReviewPercent",label:"Steam hodnocení",suffix:" %"},
           {key:"minDiscount",label:"Minimální sleva",suffix:" %"}] as const).map(x=><label className="space-y-1.5 text-xs" key={x.key}>
          <span>{x.label}: <strong>{state.radar[x.key]}{x.suffix}</strong></span>
          <input type="range" min={0} max={100} step={5} value={state.radar[x.key]}
            data-testid={"radar-"+x.key} onChange={e=>updateRadar({[x.key]:Number(e.target.value)})}
            className="w-full accent-[hsl(var(--primary))]"/>
        </label>)}
      </div>
      <p className="text-[11px] text-muted-foreground">
        Live Search neuchovává historii změn cen a neskenuje na pozadí. Filtry a Match Score lze dál použít na aktuálně načtené hry.
        {" "}Aktuálně odpovídá přísným kritériím radaru {matched.length} her.
      </p>
      {state.radar.enabled&&unseen.length>0?<div data-testid="radar-unseen" className="space-y-2 rounded-md border border-primary/30 p-3">
        <div className="flex items-center justify-between gap-2 text-sm"><strong>Nové nabídky ({unseen.length})</strong>
          <button type="button" className="text-xs text-primary hover:underline" onClick={()=>updateRadar({lastCheckedAt:Date.now()})}>Označit jako přečtené</button>
        </div>
        {unseen.slice(0,12).map(g=><a className="flex justify-between gap-2 text-xs hover:text-primary" key={g.appid}
          href={g.steamUrl} target="_blank" rel="noopener noreferrer"><span>{g.name}</span><span>−{g.discountPercent} % · Shoda {scoreGame(g,state.profile).score??"neověřena"}</span></a>)}
      </div>:null}
    </section>

    <section className="rounded-xl border border-border bg-panel p-4 space-y-3">
      <h2 className="flex items-center gap-2 font-display text-base font-semibold"><Gem className="size-4 text-primary"/> Skryté klenoty ({gems.length})</h2>
      <p className="text-xs text-muted-foreground">Kvalifikace vyžaduje ověřené Steam tagy a recenze; v úsporném Live Search režimu nemusí být všechny údaje dostupné. Pro širší doporučení použijte Nejlepší shody.</p>
      {gems.length?<div className="grid gap-2 sm:grid-cols-2">
        {gems.slice(0,12).map(g=><div className="flex justify-between items-start gap-2 rounded border border-border/70 p-2 text-xs" key={g.appid}>
          <div><a href={g.steamUrl} target="_blank" rel="noopener noreferrer" className="font-medium hover:text-primary">{g.name} <ExternalLink className="inline size-3"/></a>
            <p className="mt-1 text-muted-foreground">{g.reviewPercent} % · {g.reviewCount} recenzí · Shoda {scoreGame(g,state.profile).score??"neověřena"}</p></div>
          <button type="button" onClick={()=>toggleDisliked(g.appid)} className="shrink-0 text-muted-foreground hover:text-primary" aria-label={"Skrýt "+g.name} title="Tohle mi nedoporučuj"><EyeOff className="size-4"/></button>
        </div>)}
      </div>:<p className="text-xs text-muted-foreground">{gamesLoading?"Načítání…":"Zatím žádná hra nesplňuje všechny podmínky. Je potřeba ověřit více tagů a recenzí."}</p>}
    </section>

    <section className="rounded-xl border border-border bg-panel p-4 space-y-3">
      <h2 className="flex items-center gap-2 font-display text-base font-semibold"><Library className="size-4 text-primary"/> Moje Steam knihovna ({state.ownedGames.length})</h2>
      <p className="text-xs text-muted-foreground">Vlastněné hry se skryjí z doporučení. Import vyžaduje přihlášení přes Steam a serverový Web API klíč; ruční přidání funguje bez něj. Seznam zůstává uložený pouze v tomto prohlížeči.</p>
      <div className="flex flex-wrap gap-2">
        <button data-testid="import-owned" disabled={libraryLoading} onClick={()=>void importSteam()} className="rounded border border-primary/50 px-3 py-2 text-xs text-primary disabled:opacity-50">
          <RefreshCw className="mr-1 inline size-3"/> {libraryLoading?"Načítám…":"Načíst vlastní knihovnu ze Steamu"}
        </button>
        {authLoading?<span className="rounded border border-border px-3 py-2 text-xs text-muted-foreground">Ověřuji přihlášení…</span>
          :steamId?<span data-testid="radar-steam-connected" className="rounded border border-positive/40 px-3 py-2 text-xs text-positive">
            Steam připojen · {steamId}
          </span>
          :<a data-testid="radar-steam-login" href={steamLoginUrl(SITE,"radar",typeof window!=="undefined"?window.location.hostname:"")}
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

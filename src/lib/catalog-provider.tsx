import {useAction} from "convex/react"
import {createContext,useCallback,useContext,useMemo,useState,type ReactNode} from "react"
import {api} from "../../convex/_generated/api"
import type {Game,SyncStatus} from "./types"
import {excludeDlc} from "./dlc"
import {eligibleDeals} from "./quality"
import {withLiveMetadata} from "../../convex/live_game_mapping"
import {appendUniqueGames} from "./steam-deals-pagination"

type LiveMode="idle"|"search"|"deals"
type CatalogContextValue={
  baseGames:Game[]
  discoveryGames:Game[]
  gamesLoading:boolean
  loadingMore:boolean
  status:SyncStatus
  statusLoading:boolean
  syncNow:()=>Promise<void>
  loadMoreDeals:()=>Promise<void>
  nextDealsStart:number|null
  steamTotalCount:number|null
  searchNow:(term:string)=>Promise<void>
  enrichGame:(appid:number)=>Promise<void>
  refreshWatchlist:(items:{appid:number;name:string}[])=>Promise<number>
  watchlistGames:Game[]
  watchlistLoading:boolean
  mode:LiveMode
  fetchedAt:number|null
  syncing:boolean
  syncError:string|null
}
const CatalogContext=createContext<CatalogContextValue|null>(null)

/** Games exist only in React memory until the page is reloaded.
 * Saved preferences, dismissed IDs and local wishlist stay in browser local storage.
 * No scheduled scans, Convex game documents, mutation writes, or automatic requests.
 */
export function CatalogProvider({children}:{children:ReactNode}){
  const searchLive=useAction(api.live_store.search)
  const dealsLive=useAction(api.live_store.deals)
  const detailLive=useAction(api.live_store.detail)
  const wishlistLive=useAction(api.live_store.wishlist)
  const [watchlistGames,setWatchlistGames]=useState<Game[]>([])
  const [watchlistLoading,setWatchlistLoading]=useState(false)
  const [games,setGames]=useState<Game[]>([])
  const [mode,setMode]=useState<LiveMode>("idle")
  const [fetchedAt,setFetchedAt]=useState<number|null>(null)
  const [nextDealsStart,setNextDealsStart]=useState<number|null>(null)
  const [steamTotalCount,setSteamTotalCount]=useState<number|null>(null)
  const [busy,setBusy]=useState(false)
  const [loadingMore,setLoadingMore]=useState(false)
  const [syncError,setSyncError]=useState<string|null>(null)
  const baseGames=useMemo(()=>excludeDlc(games),[games])
  const discoveryGames=useMemo(()=>eligibleDeals(baseGames),[baseGames])
  const status=useMemo<SyncStatus>(()=>({
    state:null,syncEnabled:false,storedGames:games.length,
    enrichedGames:games.filter(g=>g.enrichedAt!==null).length,
    eligibleGames:games.filter(g=>g.discountPercent>0).length,
    metacriticGames:games.filter(g=>typeof g.metacriticScore==="number").length,
    metacriticChecked:games.filter(g=>typeof g.metacriticScore==="number").length,
    maxGames:steamTotalCount??0,
  }),[games,steamTotalCount])

  const searchNow=useCallback(async(term:string)=>{
    const clean=term.trim()
    if(clean.length<2||clean.length>60){setSyncError("Zadejte název hry o délce 2 až 60 znaků.");return}
    if(busy)return
    setBusy(true);setSyncError(null)
    try{
      const result=await searchLive({term:clean})
      setGames(result.games);setFetchedAt(result.fetchedAt);setMode("search")
      setNextDealsStart(null);setSteamTotalCount(null)
    }catch(err){setSyncError(err instanceof Error?err.message:"Steam vyhledávání nyní není dostupné.")}
    finally{setBusy(false)}
  },[searchLive,busy])

  const syncNow=useCallback(async()=>{
    if(busy)return
    setBusy(true);setSyncError(null)
    try{
      const result=await dealsLive({start:0})
      setGames(result.games);setFetchedAt(result.fetchedAt);setMode("deals")
      setNextDealsStart(result.nextStart);setSteamTotalCount(result.totalCount)
    }catch(err){setSyncError(err instanceof Error?err.message:"Steam nyní nevrací slevové nabídky.")}
    finally{setBusy(false)}
  },[dealsLive,busy])

  const loadMoreDeals=useCallback(async()=>{
    if(busy||mode!=="deals"||nextDealsStart===null)return
    setBusy(true);setLoadingMore(true);setSyncError(null)
    try{
      const result=await dealsLive({start:nextDealsStart})
      // Steam catalogue order can move between clicks. Ignore overlapping App IDs.
      setGames(current=>appendUniqueGames(current,result.games))
      setNextDealsStart(result.nextStart)
      if(result.totalCount!==null)setSteamTotalCount(result.totalCount)
    }catch(err){
      // Preserve previously loaded pages and allow retry at the same offset.
      setSyncError(err instanceof Error?err.message:"Další nabídky Steamu se nepodařilo načíst.")
    }finally{setBusy(false);setLoadingMore(false)}
  },[dealsLive,busy,mode,nextDealsStart])

  const enrichGame=useCallback(async(appid:number)=>{
    const result=await detailLive({appid})
    const apply=(list:Game[])=>list.map(g=>
      g.appid===appid?withLiveMetadata(g,result.details,result.spy,result.fetchedAt):g)
    setGames(apply)
    setWatchlistGames(apply)
  },[detailLive])

  const refreshWatchlist=useCallback(async(items:{appid:number;name:string}[])=>{
    if(watchlistLoading)return 0
    setWatchlistLoading(true)
    try{
      const result=await wishlistLive({items:items.slice(0,20)})
      setWatchlistGames(result.games)
      return result.games.length
    }finally{setWatchlistLoading(false)}
  },[wishlistLive,watchlistLoading])

  const value=useMemo<CatalogContextValue>(()=>({
    baseGames,discoveryGames,gamesLoading:busy&&!loadingMore,loadingMore,
    status,statusLoading:false,syncNow,loadMoreDeals,nextDealsStart,steamTotalCount,searchNow,enrichGame,
    refreshWatchlist,watchlistGames,watchlistLoading,
    mode,fetchedAt,syncing:busy,syncError,
  }),[baseGames,discoveryGames,busy,loadingMore,status,syncNow,loadMoreDeals,nextDealsStart,steamTotalCount,searchNow,enrichGame,refreshWatchlist,watchlistGames,watchlistLoading,mode,fetchedAt,syncError])
  return <CatalogContext.Provider value={value}>{children}</CatalogContext.Provider>
}
function useContextValue():CatalogContextValue{
  const ctx=useContext(CatalogContext)
  if(!ctx)throw new Error("SteamRadar: CatalogProvider is required.")
  return ctx
}
export function useCatalog({includeLowReview=false,includeWatchlist=false}:{includeLowReview?:boolean;includeWatchlist?:boolean}={}){
  const ctx=useContextValue()
  const selected=includeLowReview?ctx.baseGames:ctx.discoveryGames
  return {
    games:includeWatchlist?[...selected,...ctx.watchlistGames.filter(g=>!selected.some(x=>x.appid===g.appid))]:selected,
    gamesLoading:ctx.gamesLoading,loadingMore:ctx.loadingMore,status:ctx.status,statusLoading:ctx.statusLoading,
    syncNow:ctx.syncNow,loadMoreDeals:ctx.loadMoreDeals,nextDealsStart:ctx.nextDealsStart,steamTotalCount:ctx.steamTotalCount,
    searchNow:ctx.searchNow,mode:ctx.mode,fetchedAt:ctx.fetchedAt,
    refreshWatchlist:ctx.refreshWatchlist,watchlistGames:ctx.watchlistGames,watchlistLoading:ctx.watchlistLoading,
    syncing:ctx.syncing,syncError:ctx.syncError,
  }
}
export function useEnrichGame(){
  return useContextValue().enrichGame
}

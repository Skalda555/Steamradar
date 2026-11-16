import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react"
import { GameDetailDialog } from "../components/game-detail-dialog"
import { scoreGame } from "./match"
import { useUserData } from "./user-store"
import { useCatalog, useEnrichGame } from "./use-catalog"
import { withLiveMetadata, type AppDetails, type SteamSpyDetails } from "./live-game-mapping"
import { localApiPost } from "./local-api"
import type { Game } from "./types"

type DetailContextValue = {
  openGame: (game: number | Game) => void
}

const DetailContext = createContext<DetailContextValue | null>(null)

export function DetailProvider({ children }: { children: React.ReactNode }) {
  const { games } = useCatalog({ includeLowReview: true, includeWatchlist: true })
  const { state, toggleWatchlist } = useUserData()
  const enrich = useEnrichGame()
  const [appid, setAppid] = useState<number | null>(null)
  const [selectedGame, setSelectedGame] = useState<Game | null>(null)
  const [enriching, setEnriching] = useState(false)
  const enrichmentRequest = useRef(0)
  // Selected game metadata loads from Steam through the local API, not from SQLite.
  const game = useMemo(
    () => appid===null?null:(games.find(entry=>entry.appid===appid)??(selectedGame?.appid===appid?selectedGame:null)),
    [appid,games,selectedGame],
  )
  const match = useMemo(
    () => (game ? scoreGame(game, state.profile) : null),
    [game, state.profile],
  )
  const watched = game ? state.watchlist.some((entry) => entry.appid === game.appid) : false

  const openGame = useCallback(
    (target: number | Game) => {
      const nextAppid = typeof target === "number" ? target : target.appid
      const found = games.find((entry) => entry.appid === nextAppid)
      const initialGame = found ?? (typeof target === "number" ? null : target)
      const requestId = ++enrichmentRequest.current
      setAppid(nextAppid)
      setSelectedGame(initialGame)
      setEnriching(false)
      if (!initialGame || (initialGame.enrichedAt !== null && (initialGame.shortDescription !== null || initialGame.descriptionAvailable))) return

      setEnriching(true)
      if (found) {
        void enrich(nextAppid).finally(() => {
          if (requestId === enrichmentRequest.current) setEnriching(false)
        })
        return
      }
      void localApiPost<{details:AppDetails|null;spy:SteamSpyDetails|null;fetchedAt:number}>(
        "/api/steam/detail", { appid: nextAppid },
      ).then(result => {
        if (requestId === enrichmentRequest.current) {
          setSelectedGame(current => current?.appid === nextAppid
            ? withLiveMetadata(current, result.details, result.spy, result.fetchedAt)
            : current)
        }
      }).catch(() => {
        // Keep the Steam search result usable even when optional detail metadata is unavailable.
      }).finally(() => {
        if (requestId === enrichmentRequest.current) setEnriching(false)
      })
    },
    [games, enrich],
  )

  const value = useMemo(() => ({ openGame }), [openGame])

  return (
    <DetailContext.Provider value={value}>
      {children}
      <GameDetailDialog
        game={game}
        match={match}
        watched={watched}
        enriching={enriching}
        onClose={() => { enrichmentRequest.current++; setAppid(null); setSelectedGame(null); setEnriching(false) }}
        onToggleWatch={() => {
          if (!game) return
          toggleWatchlist({
            appid: game.appid,
            name: game.name,
            addedAt: Date.now(),
            targetPrice: null,
            minDiscount: null,
            note: null,
          })
        }}
      />
    </DetailContext.Provider>
  )
}

export function useGameDetail(): DetailContextValue {
  const context = useContext(DetailContext)
  if (!context) throw new Error("useGameDetail musí být použito uvnitř DetailProvider")
  return context
}

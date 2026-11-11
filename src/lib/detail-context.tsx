import { createContext, useCallback, useContext, useMemo, useState } from "react"
import { GameDetailDialog } from "../components/game-detail-dialog"
import { scoreGame } from "./match"
import { useUserData } from "./user-store"
import { useCatalog, useEnrichGame } from "./use-catalog"

type DetailContextValue = {
  openGame: (appid: number) => void
}

const DetailContext = createContext<DetailContextValue | null>(null)

export function DetailProvider({ children }: { children: React.ReactNode }) {
  const { games } = useCatalog({ includeLowReview: true, includeWatchlist: true })
  const { state, toggleWatchlist } = useUserData()
  const enrich = useEnrichGame()
  const [appid, setAppid] = useState<number | null>(null)
  const [enriching, setEnriching] = useState(false)
  // Selected game metadata loads from Steam through the local API, not from SQLite.
  const game = useMemo(
    () => appid===null?null:(games.find(entry=>entry.appid===appid)??null),
    [appid,games],
  )
  const match = useMemo(
    () => (game ? scoreGame(game, state.profile) : null),
    [game, state.profile],
  )
  const watched = game ? state.watchlist.some((entry) => entry.appid === game.appid) : false

  const openGame = useCallback(
    (nextAppid: number) => {
      setAppid(nextAppid)
      const found = games.find((entry) => entry.appid === nextAppid)
      if (found && (found.enrichedAt === null || (found.shortDescription === null && !found.descriptionAvailable))) {
        setEnriching(true)
        void enrich(nextAppid).finally(() => setEnriching(false))
      }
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
        onClose={() => setAppid(null)}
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

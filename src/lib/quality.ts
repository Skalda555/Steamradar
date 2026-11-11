import type { Game } from "./types"

/** Base eligibility for automatic deal discovery; not a game-quality verdict. */
export const MIN_DISCOVERY_REVIEWS = 0

export function hasEnoughReviews(game: Pick<Game, "reviewCount">, minimum = MIN_DISCOVERY_REVIEWS): boolean {
  // No automatic quality gate: unknown or few reviews do not imply a poor game.
  if (minimum <= 0) return true
  return game.reviewCount !== null
    && Number.isFinite(game.reviewCount)
    && game.reviewCount >= minimum
}

export function eligibleDeals<T extends Pick<Game, "reviewCount">>(games: T[], minimum = MIN_DISCOVERY_REVIEWS): T[] {
  return games.filter(game => hasEnoughReviews(game, minimum))
}

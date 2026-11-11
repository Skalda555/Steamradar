/** Normalize independently observed Steam search listing price vs stale details.
 * Only an explicit "free" final-price label permits a zero-price correction.
 * No exchange rates or guessed discounts are used.
 */
export function reconcileSteamPrice<T extends {
  priceFinal: number | null
  priceFinalText: string | null
  discountPercent: number
}>(game: T): T {
  const labeledFree = /^(zdarma|free|bezplatn(?:ě|e)|0[,.]00\s*(?:€|kč|eur|czk)?)$/i.test(
    game.priceFinalText?.trim() ?? "",
  )
  if (labeledFree && game.discountPercent === 100 && game.priceFinal !== 0) {
    return { ...game, priceFinal: 0 }
  }
  return game
}

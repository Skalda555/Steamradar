/** Explicit, limited game-key comparison pilot. No purchases, scraping or guessed prices. */
export const PILOT_APPIDS = [
  1184370, 1903340, 252490, 239140, 3241660,
  275850, 3527290, 49520, 12210, 477160,
  812140, 534380, 582160, 1942280, 728880,
  420530, 1285190, 678950, 1272080, 1562430,
] as const

export const PROVIDERS = ["hrk", "g2a", "kinguin"] as const
export type Provider = typeof PROVIDERS[number]

export const PROVIDER_META: Record<Provider, { label: string; url: string; access: string }> = {
  hrk: { label: "HRK Game", url: "https://www.hrkgame.com/en/account/affiliate_program/", access: "Požádat o produktový feed" },
  g2a: { label: "G2A", url: "https://www.g2a.com/integration-api/documentation/export-v2/", access: "Požádat o Export API přístup" },
  kinguin: { label: "Kinguin", url: "https://www.kinguin.net/dev-portal/api-access", access: "Požádat o obchodní API přístup" },
}
export type MarketplaceQuote = {
  appid: number
  provider: Provider
  title: string
  priceCents: number
  currency: "EUR"
  region: "GLOBAL" | "EU" | "CZ"
  activation: "Steam"
  edition: "base"
  checkedAt: number
  productUrl: string | null
  note: string
}

export function euroCents(input: unknown): number | null {
  if (typeof input !== "string" && typeof input !== "number") return null
  const s = String(input).trim()
  if (!/^(0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(s)) return null
  const [whole, decimals = ""] = s.split(".")
  const value = Number(whole) * 100 + Number(decimals.padEnd(2,"0"))
  return Number.isSafeInteger(value) && value > 0 ? value : null
}

/** Fail closed: a similarly named upgrade, different edition, account or platform is NOT a price comparison. */
export function verifyMarketplaceVariant(args: {
  expectedAppid: number
  mappedAppid: number
  title: string
  activation: string
  region: string
  edition: string
  delivery: string
}): { valid: boolean; reason: string } {
  if (args.expectedAppid !== args.mappedAppid || !PILOT_APPIDS.includes(args.expectedAppid as typeof PILOT_APPIDS[number]))
    return { valid: false, reason: "Neověřené párování Steam App ID" }
  if (!/^(Steam|PC Steam)$/i.test(args.activation.trim()))
    return { valid: false, reason: "Není potvrzena aktivace na Steamu" }
  if (!/^(key|cd key|digital key)$/i.test(args.delivery.trim()))
    return { valid: false, reason: "Jde o účet, dárek nebo neznámý způsob dodání" }
  if (!/^(base|standard|standard edition)$/i.test(args.edition.trim()))
    return { valid: false, reason: "Neshoduje se edice hry" }
  if (!/^(global|eu|europe|cz|czech republic)$/i.test(args.region.trim()))
    return { valid: false, reason: "Není potvrzena aktivace v ČR" }
  if (/\b(?:dlc|season pass|upgrade|account|shared account|offline activation|preorder|pre-order)\b/i.test(args.title))
    return { valid: false, reason: "Podezření na doplněk nebo jiný způsob dodání" }
  return { valid: true, reason: "Shodné Steam App ID a ověřené parametry klíče" }
}

export function normaliseRegion(text: string): MarketplaceQuote["region"] {
  return /^(eu|europe)$/i.test(text) ? "EU" : /^(cz|czech republic)$/i.test(text) ? "CZ" : "GLOBAL"
}

export function usableQuote(q: MarketplaceQuote, now = Date.now()): boolean {
  return PILOT_APPIDS.includes(q.appid as typeof PILOT_APPIDS[number])
    && PROVIDERS.includes(q.provider)
    && Number.isSafeInteger(q.priceCents) && q.priceCents > 0
    && q.currency === "EUR" && q.activation === "Steam" && q.edition === "base"
    && ["GLOBAL","EU","CZ"].includes(q.region)
    && q.checkedAt <= now && now-q.checkedAt <= 24*60*60*1000
}

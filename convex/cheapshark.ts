/**
 * CheapShark read-only, on-demand adapter. No database writes, cron jobs,
 * bulk crawling, or mixing of USD quotes into Czech Steam prices.
 * CheapShark requires deal clicks to use its redirect URLs.
 */
import { v } from "convex/values"
import { action } from "./_generated/server"

const API = "https://www.cheapshark.com/api/1.0/deals"
const USER_AGENT = "SteamRadar/1.0 (personal Steam-only deal lookup)"
const MAX_RESULTS = 10

export type CheapSharkSteamDeal = {
  appid: number
  title: string
  dealId: string
  redirectUrl: string
  salePriceUsd: number
  normalPriceUsd: number
  savingsPercent: number
  steamRatingPercent: number | null
  source: "cheapshark"
  store: "Steam"
  currency: "USD"
}

export function parseCheapSharkDeals(input: unknown): CheapSharkSteamDeal[] {
  if (!Array.isArray(input)) throw new Error("CheapShark vrátil neplatný formát dat.")
  const found = new Map<number, CheapSharkSteamDeal>()
  for (const value of input) {
    if (!value || typeof value !== "object") continue
    const row = value as Record<string, unknown>
    // Fail closed: never include other stores, uncertain IDs, or incomplete prices.
    if (String(row.storeID) !== "1") continue
    const appid = Number(row.steamAppID)
    const title = typeof row.title === "string" ? row.title.trim() : ""
    const dealId = typeof row.dealID === "string" ? row.dealID : ""
    const sale = Number(row.salePrice)
    const normal = Number(row.normalPrice)
    if (!Number.isSafeInteger(appid) || appid <= 0 || !title || !dealId ||
        !Number.isFinite(sale) || !Number.isFinite(normal) ||
        sale < 0 || normal <= sale || normal <= 0) continue
    const rawSavings = Number(row.savings)
    const savings = Number.isFinite(rawSavings) ? rawSavings : (1 - sale / normal) * 100
    const rating = row.steamRatingPercent == null || row.steamRatingPercent === ""
      ? null : Number(row.steamRatingPercent)
    const deal: CheapSharkSteamDeal = {
      appid,
      title,
      dealId,
      redirectUrl: "https://www.cheapshark.com/redirect?dealID=" + (/%[0-9a-fA-F]{2}/.test(dealId) ? dealId : encodeURIComponent(dealId)),
      salePriceUsd: sale,
      normalPriceUsd: normal,
      savingsPercent: Math.max(0, Math.min(100, savings)),
      steamRatingPercent: rating !== null && Number.isFinite(rating) && rating >= 0 && rating <= 100 ? rating : null,
      source: "cheapshark",
      store: "Steam",
      currency: "USD",
    }
    const previous = found.get(appid)
    if (!previous || deal.salePriceUsd < previous.salePriceUsd) found.set(appid, deal)
  }
  return [...found.values()].slice(0, MAX_RESULTS)
}

/** Explicit user-initiated title lookup only. Never call from a scheduled job. */
export const searchSteamDeals = action({
  args: { title: v.string() },
  handler: async (_ctx, { title }) => {
    const query = title.trim()
    if (query.length < 3 || query.length > 100) {
      throw new Error("Zadejte název hry o délce 3 až 100 znaků.")
    }
    const params = new URLSearchParams({
      storeID: "1",
      onSale: "1",
      title: query,
      exact: "0",
      pageSize: String(MAX_RESULTS),
      pageNumber: "0",
    })
    const response = await fetch(API + "?" + params, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(10000),
    })
    if (response.status === 429) {
      throw new Error("CheapShark omezil počet požadavků. Zkuste to později.")
    }
    if (!response.ok) throw new Error("CheapShark API není dostupné (HTTP " + response.status + ").")
    const rows = parseCheapSharkDeals(await response.json())
    return {
      query,
      source: "CheapShark",
      store: "Steam",
      currency: "USD",
      checkedAt: Date.now(),
      deals: rows,
      note: "Orientační ceny CheapShark v USD, nikoli české Steam ceny. Nabídky otevírejte přes CheapShark přesměrování.",
    }
  },
})

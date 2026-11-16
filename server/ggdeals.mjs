const DEFAULT_URL = "https://api.gg.deals/v1/prices/by-steam-app-id/"

export function configuredGGDealsApiKey(env = process.env) {
  for (const name of ["GGDEALS_API_KEY", "GGDEALS_API"]) {
    const value = env[name]
    if (typeof value === "string" && value.trim()) return value
  }
  return undefined
}

export function parseGGDealsPrices(payload, appid) {
  if (!payload || typeof payload !== "object") throw new Error("GG.deals nevrátil platná data.")
  const envelope = payload
  if (envelope.success !== true || !envelope.data || typeof envelope.data !== "object") {
    throw new Error("GG.deals nevrátil cenová data.")
  }
  const raw = envelope.data[String(appid)]
  if (raw == null) return null
  if (typeof raw !== "object") throw new Error("GG.deals: nesprávný formát položky.")
  const prices = raw.prices
  if (!prices || typeof prices !== "object") throw new Error("GG.deals: chybějící ceny.")
  const currency = typeof prices.currency === "string" && /^[A-Z]{3}$/.test(prices.currency) ? prices.currency : ""
  if (!currency) throw new Error("GG.deals: neznámá měna.")
  const url = typeof raw.url === "string" && /^https:\/\/gg\.deals\/(?:game|pack)\/[a-z0-9-]+\/?(?:\?.*)?$/i.test(raw.url)
    ? raw.url : `https://gg.deals/steam/app/${appid}/`
  return {
    appid,
    title: typeof raw.title === "string" ? raw.title.slice(0, 200) : "",
    url,
    currency,
    currentRetailCents: amountToCents(prices.currentRetail),
    currentKeyshopsCents: amountToCents(prices.currentKeyshops),
    historicalRetailCents: amountToCents(prices.historicalRetail),
    historicalKeyshopsCents: amountToCents(prices.historicalKeyshops),
  }
}

export async function lookupGGDeals(appid, { apiKey = configuredGGDealsApiKey(), fetchImpl = fetch, now = Date.now } = {}) {
  if (!Number.isSafeInteger(appid) || appid <= 0 || appid > 100_000_000) {
    throw new HttpError(400, "Neplatné Steam App ID.")
  }
  if (typeof apiKey !== "string" || !apiKey.trim()) {
    throw new HttpError(503, "GG.deals API klíč není nastaven na serveru.")
  }

  const url = new URL(DEFAULT_URL)
  url.searchParams.set("key", apiKey.trim())
  url.searchParams.set("ids", String(appid))
  url.searchParams.set("region", "eu")
  let response
  try {
    response = await fetchImpl(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(7000) })
  } catch (error) {
    const code = error?.cause?.code
    const safeCode = typeof code === "string" && /^[A-Z_]+$/.test(code) ? code : "unknown"
    console.error("GG.deals connection failure", { name: error?.name ?? "unknown", code: safeCode })
    throw new HttpError(502, "GG.deals momentálně neodpovídá. Zkuste to později.")
  }

  if (response.status === 400) {
    const body = await response.json().catch(() => null)
    if (typeof body?.data?.message === "string" && /confirm your email/i.test(body.data.message)) {
      throw new HttpError(400, "GG.deals: nejprve potvrďte e-mailovou adresu ve svém účtu.")
    }
    throw new HttpError(400, "GG.deals odmítl požadavek. Zkontrolujte stav API klíče.")
  }
  if (response.status === 429) throw new HttpError(429, "GG.deals: překročen limit API. Zkuste to později.")
  if (response.status === 401 || response.status === 403) {
    throw new HttpError(403, "GG.deals odmítl API klíč nebo přístup. Ověřte oprávnění klíče.")
  }
  if (!response.ok) throw new HttpError(502, `GG.deals je nyní nedostupný (HTTP ${response.status}).`)

  let payload
  try { payload = await response.json() } catch { throw new HttpError(502, "GG.deals vrátil nečitelná data.") }
  try {
    return { appid, region: "eu", checkedAt: now(), price: parseGGDealsPrices(payload, appid), source: "GG.deals" }
  } catch (error) {
    throw new HttpError(502, error instanceof Error ? error.message : "GG.deals vrátil neplatná cenová data.")
  }
}

function amountToCents(raw) {
  if (typeof raw !== "string" || !/^(0|[1-9]\d{0,6})(?:\.\d{1,2})?$/.test(raw)) return null
  const [whole, fraction = ""] = raw.split(".")
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"))
  return Number.isSafeInteger(cents) && cents >= 0 ? cents : null
}

export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

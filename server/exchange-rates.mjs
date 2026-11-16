const CNB_URL = "https://www.cnb.cz/cs/financni-trhy/devizovy-trh/kurzy-devizoveho-trhu/kurzy-devizoveho-trhu/denni_kurz.xml"
const CACHE_TTL_MS = 24 * 60 * 60 * 1000
const USER_AGENT = "SteamRadar/1.0 (daily currency display conversion)"

let cache = null
let inFlight = null

export async function getExchangeRates({ fetchImpl = fetch, now = Date.now } = {}) {
  const currentTime = now()
  if (cache && currentTime - cache.fetchedAt < CACHE_TTL_MS) return cache
  if (inFlight) return inFlight

  inFlight = (async () => {
    try {
      const response = await fetchImpl(CNB_URL, {
        headers: { Accept: "application/xml, text/xml", "User-Agent": USER_AGENT },
        signal: AbortSignal.timeout(8000),
      })
      if (!response.ok) throw new Error("ČNB kurzovní lístek není dostupný.")
      const rates = parseCnbRates(await response.text())
      cache = { ...rates, fetchedAt: now(), stale: false }
      return cache
    } catch (error) {
      if (cache) return { ...cache, stale: true }
      throw error
    }
  })()

  try {
    return await inFlight
  } finally {
    inFlight = null
  }
}

export function parseCnbRates(xml) {
  if (typeof xml !== "string" || xml.length > 256_000) throw new Error("ČNB vrátila neplatný kurzovní lístek.")
  const root = xml.match(/<kurzy\b([^>]*)>/i)
  if (!root) throw new Error("ČNB vrátila neplatný kurzovní lístek.")
  const rootAttributes = parseAttributes(root[1])
  const dateMatch = rootAttributes.datum?.match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  if (!dateMatch) throw new Error("Kurzovní lístek ČNB neobsahuje platné datum.")

  const rates = { CZK: 1 }
  for (const row of xml.matchAll(/<radek\b([^>]*)\/?\s*>/gi)) {
    const attributes = parseAttributes(row[1])
    const code = attributes.kod
    const amount = Number(attributes.mnozstvi)
    const rate = Number(String(attributes.kurz ?? "").replace(",", "."))
    if (!/^[A-Z]{3}$/.test(code ?? "") || !Number.isFinite(amount) || amount <= 0 || !Number.isFinite(rate) || rate <= 0) continue
    rates[code] = rate / amount
  }
  if (!Number.isFinite(rates.EUR) || rates.EUR <= 0) throw new Error("Kurz EUR/CZK v kurzovním lístku ČNB chybí.")

  return {
    baseCurrency: "CZK",
    rates,
    rateDate: `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`,
    source: "ČNB",
  }
}

export function resetExchangeRateCache() {
  cache = null
  inFlight = null
}

function parseAttributes(text) {
  return Object.fromEntries([...text.matchAll(/([\w-]+)="([^"]*)"/g)].map((match) => [match[1], match[2]]))
}

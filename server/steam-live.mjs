const USER_AGENT = "SteamRadar/1.0 (personal Steam deal discovery; low-volume client)"
const BROWSE_URL = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/"
const PILOT_APPIDS = [1184370,1903340,252490,239140,3241660,275850,3527290,49520,12210,477160,
  812140,534380,582160,1942280,728880,420530,1285190,678950,1272080,1562430]

export async function fetchSteamAppDetails(appid, fetchImpl = fetch) {
  const url = new URL("https://store.steampowered.com/api/appdetails")
  url.searchParams.set("appids", String(appid))
  url.searchParams.set("cc", "cz")
  url.searchParams.set("l", "czech")
  url.searchParams.set("filters", "genres,categories,basic,release_date,developers,publishers,type,platforms,price_overview,is_free,header_image,metacritic")
  const response = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(9000) })
  if (!response.ok) throw new Error("Steam metadata is temporarily unavailable.")
  const payload = await response.json()
  const entry = payload?.[String(appid)]
  if (!entry?.success || !entry.data) return null
  const data = entry.data
  const releaseDateText = data.release_date?.date ?? null
  const year = releaseDateText?.match(/(\d{4})/)
  const price = data.price_overview
  const platforms = []
  if (data.platforms?.windows) platforms.push("win")
  if (data.platforms?.mac) platforms.push("mac")
  if (data.platforms?.linux) platforms.push("linux")
  return {
    genreIds: (data.genres ?? []).map(genre => String(genre.id)), genres: [], genreLabels: [],
    categories: normalizeCategories((data.categories ?? []).map(category => category.description)),
    shortDescription: typeof data.short_description === "string" ? data.short_description : null,
    developers: Array.isArray(data.developers) ? data.developers : [],
    publishers: Array.isArray(data.publishers) ? data.publishers : [],
    appType: data.type ?? null, isFree: Boolean(data.is_free), releaseDateText,
    releaseYear: year ? Number(year[1]) : null, platforms,
    headerImage: typeof data.header_image === "string" ? data.header_image : null,
    currency: price?.currency ?? null, priceInitial: price?.initial ?? null,
    priceFinal: price?.final ?? null, priceInitialText: price?.initial_formatted || null,
    priceFinalText: price?.final_formatted || null, discountPercent: price?.discount_percent ?? null,
    metacriticScore: Number.isInteger(data.metacritic?.score) && data.metacritic.score >= 0 && data.metacritic.score <= 100
      ? data.metacritic.score : null,
  }
}

export async function fetchSteamSpy(appid, fetchImpl = fetch) {
  const url = new URL("https://steamspy.com/api.php")
  url.searchParams.set("request", "appdetails")
  url.searchParams.set("appid", String(appid))
  const response = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(7000) })
  if (!response.ok) return null
  const payload = await response.json()
  const positive = typeof payload.positive === "number" ? payload.positive : 0
  const negative = typeof payload.negative === "number" ? payload.negative : 0
  const total = positive + negative
  return { tags: payload.tags && typeof payload.tags === "object" ? Object.keys(payload.tags).slice(0, 20) : [],
    reviewPercent: total > 0 ? Math.round(positive / total * 100) : null, reviewCount: total > 0 ? total : null }
}

export async function searchSteamGames(term, fetchImpl = fetch, now = Date.now) {
  const name = String(term ?? "").trim().replace(/\s+/g, " ")
  if (name.length < 2 || name.length > 60 || /[\x00-\x1F]/.test(name)) {
    throw new HttpError(400, "Zadejte název hry o délce 2 až 60 znaků.")
  }
  const url = new URL("https://store.steampowered.com/api/storesearch/")
  url.searchParams.set("term", name)
  url.searchParams.set("l", "english")
  url.searchParams.set("cc", "cz")
  let response
  try { response = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(9000) }) }
  catch { throw new HttpError(502, "Vyhledávání ve Steamu je dočasně nedostupné.") }
  if (!response.ok) throw new HttpError(502, "Vyhledávání ve Steamu je dočasně nedostupné.")
  const payload = await response.json().catch(() => null)
  if (!Array.isArray(payload?.items)) throw new HttpError(502, "Steam nevrátil seznam her.")
  const potential = payload.items.filter(item => item?.type === "app" && isAppId(item.id)).slice(0, 12)
  if (!potential.length) return { term: name, items: [], searchedAt: now() }
  const storeItems = await getStoreItems(potential.map(item => item.id), { includeBasic: true }, fetchImpl)
  const verified = new Set(storeItems.filter(item => decodeStoreType(item.type) === "game")
    .map(item => Number(item.appid ?? item.id)).filter(isAppId))
  const seen = new Set()
  const items = []
  for (const item of payload.items) {
    if (items.length >= 10 || item?.type !== "app" || !isAppId(item.id) || !verified.has(item.id) || seen.has(item.id)) continue
    if (typeof item.name !== "string" || !item.name.trim() || item.name.length > 180) continue
    const price = item.price
    const currency = price?.currency === "EUR" ? "EUR" : null
    const priceInitial = currency ? safeCents(price.initial) : null
    const priceFinal = currency ? safeCents(price.final) : null
    const discountPercent = priceInitial !== null && priceFinal !== null && priceInitial > 0
      ? clamp(Math.round((priceInitial - priceFinal) / priceInitial * 100), 0, 100) : 0
    const image = typeof item.tiny_image === "string" && /^https:\/\/(?:[^/]+\.)?steamstatic\.com\//i.test(item.tiny_image)
      ? item.tiny_image : null
    seen.add(item.id)
    items.push({ appid: item.id, name: item.name.trim(), steamUrl: `https://store.steampowered.com/app/${item.id}/`,
      priceInitial, priceFinal, currency, discountPercent, image })
  }
  return { term: name, items, searchedAt: now() }
}

export async function fetchFeaturedGames(fetchImpl = fetch, now = Date.now) {
  const storeItems = await getStoreItems(PILOT_APPIDS,
    { includeBasic: true, includeAssets: true, includeBestPrice: true }, fetchImpl)
  const byId = new Map(storeItems.map(item => [Number(item.appid ?? item.id), item]))
  const games = PILOT_APPIDS.flatMap(appid => {
    const item = byId.get(appid)
    if (!item || decodeStoreType(item.type) !== "game" || typeof item.name !== "string" || !item.name.trim()) return []
    const offer = item.best_purchase_option
    const bundled = Boolean(offer?.bundleid) || (typeof offer?.included_game_count === "number" && offer.included_game_count > 1)
    const raw = offer?.final_price_in_cents
    const validPrice = !bundled && typeof raw === "string" && /^\d{1,8}$/.test(raw)
      && Number.isSafeInteger(Number(raw)) && typeof offer?.formatted_final_price === "string"
      && offer.formatted_final_price.includes("€")
    return [{ appid, name: item.name.slice(0, 180), appType: "game", steamUrl: `https://store.steampowered.com/app/${appid}/`,
      priceFinal: validPrice ? Number(raw) : null, currency: validPrice ? "EUR" : null,
      discountPercent: validPrice && typeof offer.discount_pct === "number" ? clamp(offer.discount_pct, 0, 100) : 0 }]
  })
  await Promise.all(games.filter(game => game.priceFinal === null).slice(0, 3).map(async game => {
    const details = await fetchSteamAppDetails(game.appid, fetchImpl).catch(() => null)
    if (details?.currency === "EUR" && Number.isSafeInteger(details.priceFinal) && details.priceFinal >= 0) {
      game.priceFinal = details.priceFinal
      game.currency = "EUR"
      game.discountPercent = details.discountPercent ?? 0
    }
  }))
  return { games, fetchedAt: now(), totalRequested: PILOT_APPIDS.length }
}

export async function fetchWishlistStoreItems(appids, fetchImpl = fetch) {
  const unique = [...new Set(appids.filter(isAppId))].slice(0, 150)
  const items = []
  for (let i = 0; i < unique.length; i += 50) {
    const batch = await getStoreItems(unique.slice(i, i + 50),
      { includeBasic: true, includeAssets: true, includeBestPrice: true }, fetchImpl).catch(() => [])
    items.push(...batch)
  }
  return new Map(items.map(item => [Number(item.appid ?? item.id), item]))
}

export async function getStoreItems(appids, flags, fetchImpl = fetch) {
  if (!appids.length) return []
  const payload = { ids: appids.map(appid => ({ appid })),
    context: { language: "czech", country_code: "CZ", steam_realm: 1 },
    data_request: { include_basic_info: true, ...(flags.includeAssets ? { include_assets: true } : {}),
      ...(flags.includeBestPrice ? { include_best_purchase_option: true } : {}) } }
  const url = new URL(BROWSE_URL)
  url.searchParams.set("input_json", JSON.stringify(payload))
  let response
  try { response = await fetchImpl(url, { headers: { "User-Agent": USER_AGENT, Accept: "application/json" }, signal: AbortSignal.timeout(9000) }) }
  catch { throw new HttpError(502, "Steam dočasně neodpovídá. Zkuste požadavek opakovat.") }
  if (!response.ok) throw new HttpError(502, "Steam nyní nedokázal ověřit nalezené hry.")
  const data = await response.json().catch(() => null)
  if (!Array.isArray(data?.response?.store_items)) throw new HttpError(502, "Steam nevrátil ověřené typy her.")
  return data.response.store_items.filter(item => isAppId(Number(item?.appid ?? item?.id))
    && appids.includes(Number(item.appid ?? item.id)))
}

export function decodeStoreType(value) {
  return ({ 0: "game", 1: "demo", 2: "mod", 3: "video", 4: "dlc", 5: "guide", 6: "software", 7: "music", 10: "hardware", 11: "music" })[value] ?? "unknown"
}

export function steamWishlistEntry(appid, priority, item) {
  const option = item?.best_purchase_option
  const raw = option?.final_price_in_cents
  const priceCents = raw != null && /^\d{1,8}$/.test(String(raw)) && Number.isSafeInteger(Number(raw)) ? Number(raw) : null
  const formattedPrice = option?.formatted_final_price || null
  const currency = /Kč|CZK/i.test(formattedPrice ?? "") ? "CZK"
    : /€|\bEUR\b/i.test(formattedPrice ?? "") ? "EUR" : null
  const assets = item?.assets
  let image = null
  if (typeof assets?.asset_url_format === "string") {
    const filename = assets.small_capsule || assets.header
    const path = filename ? assets.asset_url_format.replace("${FILENAME}", filename) : ""
    if (/^steam\/apps\/\d+\//.test(path)) image = `https://shared.fastly.steamstatic.com/store_item_assets/${path}`
  }
  return { appid, priority: priority ?? null, name: item?.name || null, image,
    price: formattedPrice, priceCents, currency,
    discountPercent: typeof option?.discount_pct === "number" ? clamp(option.discount_pct, 0, 100) : null,
    steamUrl: `https://store.steampowered.com/app/${appid}/` }
}

export function normalizeCategories(descriptions) {
  const keys = new Set()
  for (const value of descriptions) {
    if (/single.player/i.test(value)) keys.add("single_player")
    if (/multi.player/i.test(value)) keys.add("multiplayer")
    if (/co.op/i.test(value)) keys.add("coop")
    if (/pvp/i.test(value)) keys.add("pvp")
    if (/early access/i.test(value)) keys.add("early_access")
    if (/vr/i.test(value)) keys.add("vr")
  }
  return [...keys]
}

function isAppId(value) { return Number.isSafeInteger(value) && value > 0 && value <= 100_000_000 }
function safeCents(value) { return Number.isSafeInteger(value) && value >= 0 && value <= 100_000_000 ? value : null }
function clamp(value, min, max) { return Math.max(min, Math.min(max, value)) }

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status }
}

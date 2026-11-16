import { createHmac, randomBytes, timingSafeEqual } from "node:crypto"
import { fetchWishlistStoreItems, steamWishlistEntry } from "./steam-live.mjs"

const OPENID = "https://steamcommunity.com/openid/login"
const OPENID_NS = "http://specs.openid.net/auth/2.0"
const STEAM_ID = /^https?:\/\/steamcommunity\.com\/openid\/id\/(7656119\d{10})$/
const COOKIE = "steamradar_openid_state"
const SESSION_TTL_MS = 6 * 60 * 60 * 1000
const MAX_WISHLIST_ITEMS = 150
const DEFAULT_STEAM_ID = "76561197990488044"
const configuredSteamId = (env) => /^7656119\d{10}$/.test(env.STEAMRADAR_STEAM_ID ?? "")
  ? env.STEAMRADAR_STEAM_ID : DEFAULT_STEAM_ID

export async function handleSteamAuth(request, { fetchImpl = fetch, env = process.env, now = Date.now } = {}) {
  const url = new URL(request.url)
  const headers = corsHeaders(request, env)
  if (!isAllowedOrigin(request, env)) return json({ error: "Nepovolený původ." }, 403, headers)

  if (request.method === "OPTIONS") {
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type")
    headers.set("Access-Control-Allow-Methods", "GET, OPTIONS")
    headers.set("Access-Control-Max-Age", "600")
    return new Response(null, { status: 204, headers })
  }

  if (request.method === "GET" && url.pathname === "/steam/login") {
    let appUrl, apiUrl
    try {
      appUrl = appOrigin(env)
      apiUrl = apiOrigin(env)
      if (typeof env.STEAM_AUTH_SIGNING_SECRET !== "string" || env.STEAM_AUTH_SIGNING_SECRET.length < 32) throw new Error("Missing signing secret.")
    }
    catch { return new Response("Steam přihlášení není nakonfigurováno.", { status: 503, headers }) }
    const destination = url.searchParams.get("next") === "radar" ? "radar" : "wishlist"
    const state = `${randomBytes(24).toString("base64url")}.${destination === "radar" ? "r" : "w"}`
    const callback = new URL("/steam/callback", apiUrl)
    callback.searchParams.set("state", state)
    const params = new URLSearchParams({
      "openid.ns": OPENID_NS,
      "openid.mode": "checkid_setup",
      "openid.return_to": callback.toString(),
      "openid.realm": `${apiUrl}/`,
      "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
      "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
    })
    headers.set("Location", `${OPENID}?${params}`)
    headers.append("Set-Cookie", `${COOKIE}=${state}; Path=/steam/; Max-Age=600; HttpOnly; SameSite=Lax${apiUrl.startsWith("https:") ? "; Secure" : ""}`)
    headers.set("Cache-Control", "no-store")
    headers.set("Referrer-Policy", "no-referrer")
    headers.set("X-Content-Type-Options", "nosniff")
    return new Response(null, { status: 302, headers })
  }

  if (request.method === "GET" && url.pathname === "/steam/callback") {
    const appUrl = appOrigin(env)
    const stateCookie = cookieValue(request.headers.get("cookie"), COOKIE)
    const suppliedState = url.searchParams.get("state")
    const trusted = stateCookie && suppliedState === stateCookie ? stateCookie : null
    const returnPath = trusted?.endsWith(".r") ? "/osobni-radar" : "/steam-wishlist"
    const redirect = new URL(returnPath, appUrl)
    let steamId = null
    let expectedReturnTo
    try {
      expectedReturnTo = new URL("/steam/callback", apiOrigin(env))
      expectedReturnTo.searchParams.set("state", trusted ?? "")
    } catch { redirect.searchParams.set("steamLogin", "failed") }
    if (trusted && trusted.length > 20 && expectedReturnTo
      && url.searchParams.get("openid.mode") === "id_res"
      && url.searchParams.get("openid.ns") === OPENID_NS
      && url.searchParams.get("openid.op_endpoint") === OPENID
      && url.searchParams.get("openid.return_to") === expectedReturnTo.toString()) {
      const claimed = url.searchParams.get("openid.claimed_id") ?? ""
      const id = STEAM_ID.exec(claimed)
      if (id && url.searchParams.get("openid.identity") === claimed) {
        const verify = new URLSearchParams()
        for (const [key, value] of url.searchParams) if (key.startsWith("openid.")) verify.set(key, value)
        verify.set("openid.mode", "check_authentication")
        try {
          const response = await fetchImpl(OPENID, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: verify, signal: AbortSignal.timeout(10_000) })
          if (response.ok && /(?:^|\n)is_valid:true(?:\n|$)/.test(await response.text())) steamId = id[1]
        } catch { /* Fail closed and return a generic login error. */ }
      }
    }
    if (steamId) {
      const token = createSession(steamId, env, now())
      redirect.hash = `steam_session=${encodeURIComponent(token)}`
    } else redirect.searchParams.set("steamLogin", "failed")
    headers.set("Location", redirect.toString())
    headers.append("Set-Cookie", `${COOKIE}=; Path=/steam/; Max-Age=0; HttpOnly; SameSite=Lax${apiOrigin(env).startsWith("https:") ? "; Secure" : ""}`)
    headers.set("Cache-Control", "no-store")
    headers.set("Referrer-Policy", "no-referrer")
    return new Response(null, { status: 303, headers })
  }

  if (url.pathname === "/steam/me" && request.method === "GET") {
    const sessionSteamId = readSession(bearerToken(request), env, now())
    const steamId = sessionSteamId ?? configuredSteamId(env)
    return json({ steamId, fixed: !sessionSteamId }, 200, headers)
  }

  if (url.pathname === "/steam/wishlist" && request.method === "GET") {
    const steamId = readSession(bearerToken(request), env, now())
    if (!steamId) return json({ error: "Přihlaste se přes Steam." }, 401, headers)
    try {
      const wishlistUrl = new URL("https://api.steampowered.com/IWishlistService/GetWishlist/v1/")
      wishlistUrl.searchParams.set("steamid", steamId)
      const response = await fetchImpl(wishlistUrl, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12_000) })
      if (!response.ok) return json({ error: "Steam wishlist není dostupný. Zkontrolujte soukromí profilu." }, 502, headers)
      const payload = await response.json()
      if (!Array.isArray(payload?.response?.items)) {
        return json({ error: "Steam nevrátil veřejně dostupný wishlist. Může být prázdný nebo soukromý." }, 422, headers)
      }
      const source = payload.response.items.filter(item => validAppId(item?.appid))
      const unique = [...new Map(source.map(item => [item.appid, item])).values()]
      const visible = unique.slice(0, MAX_WISHLIST_ITEMS)
      const metadata = await fetchWishlistStoreItems(visible.map(item => item.appid), fetchImpl)
      return json({ steamId, total: unique.length, limited: unique.length > MAX_WISHLIST_ITEMS, checkedAt: now(), region: "CZ",
        items: visible.map(item => steamWishlistEntry(item.appid, item.priority, metadata.get(item.appid))) }, 200, headers)
    } catch {
      return json({ error: "Steam je momentálně nedostupný. Zkuste wishlist načíst později." }, 502, headers)
    }
  }

  if (url.pathname === "/steam/owned" && request.method === "GET") {
    const steamId = readSession(bearerToken(request), env, now()) ?? configuredSteamId(env)
    const key = env.STEAM_WEB_API_KEY
    if (!key) return json({ error: "Import knihovny čeká na serverový Steam Web API klíč. Ruční zadání zůstává dostupné." }, 503, headers)
    try {
      const ownedUrl = new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/")
      ownedUrl.searchParams.set("key", key)
      ownedUrl.searchParams.set("steamid", steamId)
      ownedUrl.searchParams.set("include_appinfo", "false")
      ownedUrl.searchParams.set("include_played_free_games", "true")
      const response = await fetchImpl(ownedUrl, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12_000) })
      if (!response.ok) return json({ error: "Steam knihovnu nelze načíst. Zkontrolujte nastavení soukromí herních podrobností." }, 502, headers)
      const payload = await response.json()
      if (!Array.isArray(payload?.response?.games)) {
        return json({ error: "Steam neposkytl veřejné herní podrobnosti nebo knihovna není dostupná." }, 422, headers)
      }
      const games = payload.response.games.filter(game => validAppId(game?.appid)).slice(0, 15_000)
        .map(game => ({ appid: game.appid, playtimeMinutes: Number.isFinite(game.playtime_forever) ? Math.max(0, Math.floor(game.playtime_forever)) : 0 }))
      return json({ steamId, games, total: payload.response.game_count ?? games.length, limited: games.length >= 15_000 }, 200, headers)
    } catch {
      return json({ error: "Steam knihovna je dočasně nedostupná." }, 502, headers)
    }
  }

  return json({ error: "Not found" }, 404, headers)
}

export function createSession(steamId, env = process.env, now = Date.now()) {
  const payload = Buffer.from(JSON.stringify({ steamId, exp: now + SESSION_TTL_MS })).toString("base64url")
  return `${payload}.${sign(payload, env)}`
}

export function readSession(token, env = process.env, now = Date.now()) {
  const parts = String(token ?? "").split(".")
  if (parts.length !== 2 || parts[0].length > 500 || parts[1].length !== 43) return null
  try {
    const expected = Buffer.from(sign(parts[0], env))
    const actual = Buffer.from(parts[1])
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
    const data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"))
    return /^7656119\d{10}$/.test(data.steamId) && Number.isFinite(data.exp) && data.exp > now ? data.steamId : null
  } catch { return null }
}

function sign(payload, env) {
  const secret = env.STEAM_AUTH_SIGNING_SECRET
  if (typeof secret !== "string" || secret.length < 32) throw new Error("Steam auth signing secret is not configured.")
  return createHmac("sha256", secret).update(payload).digest("base64url")
}
function appOrigin(env) {
  const origin = env.STEAMRADAR_PUBLIC_URL ?? "http://localhost:3000"
  const url = new URL(origin)
  if (url.pathname !== "/" || url.search || url.hash || (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1")) {
    throw new Error("Public app URL must be HTTPS (except localhost).")
  }
  return url.origin
}
function apiOrigin(env) {
  const origin = env.STEAMRADAR_PUBLIC_API_URL ?? "http://localhost:3001"
  const url = new URL(origin)
  if (url.pathname !== "/" || url.search || url.hash || (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1")) {
    throw new Error("Public API URL must be HTTPS (except localhost).")
  }
  return url.origin
}
function configuredOrigins(env) {
  return new Set([appOrigin(env), apiOrigin(env), ...(env.STEAMRADAR_CORS_ORIGINS ?? "").split(",").map(value => value.trim()).filter(Boolean)])
}
function isAllowedOrigin(request, env) {
  const origin = request.headers.get("origin")
  if (!origin) return true
  try { return configuredOrigins(env).has(origin) } catch { return false }
}
function corsHeaders(request, env) {
  const headers = new Headers({ "Cache-Control": "no-store", "Vary": "Origin", "X-Content-Type-Options": "nosniff" })
  const origin = request.headers.get("origin")
  if (origin && isAllowedOrigin(request, env)) {
    headers.set("Access-Control-Allow-Origin", origin)
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type")
    headers.set("Access-Control-Allow-Methods", "GET, OPTIONS")
  }
  return headers
}
function json(value, status, headers) {
  headers.set("Content-Type", "application/json; charset=utf-8")
  return new Response(JSON.stringify(value), { status, headers })
}
function cookieValue(cookieHeader, name) {
  const item = String(cookieHeader ?? "").split(";").map(value => value.trim()).find(value => value.startsWith(`${name}=`))
  return item ? item.slice(name.length + 1) : null
}
function bearerToken(request) { return request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "" }
function validAppId(value) { return Number.isSafeInteger(value) && value > 0 && value <= 100_000_000 }

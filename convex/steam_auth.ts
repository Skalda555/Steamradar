import { httpAction } from "./_generated/server"
import { steamLoginDestination, steamLoginState, steamLoginReturnPath, steamLoginClientParam, steamLoginClientFromState } from "./steam_login_redirect"

const OPENID = "https://steamcommunity.com/openid/login"
const NS = "http://specs.openid.net/auth/2.0"
const COOKIE = "gameradar_steam_nonce"
const TTL = 6 * 60 * 60 * 1000
const STEAM_ID = /^https?:\/\/steamcommunity\.com\/openid\/id\/(7656119\d{10})$/
const LIVE_ORIGIN = "https://yuj96dzjg3wszk91v8a0ekxx.macaly.app"

function appOrigin(): string {
  const origin = process.env.STEAM_APP_ORIGIN
  if (!origin?.startsWith("https://")) throw new Error("STEAM_APP_ORIGIN není nastaven.")
  return new URL(origin).origin
}
function cookieValue(request: Request, key: string): string | null {
  const found = (request.headers.get("cookie") || "").split(";").map(x => x.trim()).find(x => x.startsWith(key + "="))
  return found ? found.slice(key.length + 1) : null
}
function rawBase64(data: Uint8Array): string {
  return btoa(String.fromCharCode(...data)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
}
function decodeBase64(text: string): Uint8Array {
  const t = text.replace(/-/g, "+").replace(/_/g, "/")
  return Uint8Array.from(atob(t + "=".repeat((4 - t.length % 4) % 4)), x => x.charCodeAt(0))
}
async function hmac(text: string): Promise<string> {
  const secret = process.env.STEAM_AUTH_SIGNING_SECRET
  if (!secret || secret.length < 32) throw new Error("Chybí Steam auth signing secret.")
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  return rawBase64(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text))))
}
async function createSession(steamId: string): Promise<string> {
  const payload = rawBase64(new TextEncoder().encode(JSON.stringify({ steamId, exp: Date.now() + TTL })))
  return payload + "." + await hmac(payload)
}
async function readSession(token: string): Promise<string | null> {
  const parts = token.split(".")
  if (parts.length !== 2 || parts[0].length > 500 || parts[1].length !== 43) return null
  try {
    const sig = await hmac(parts[0])
    // Avoid early-return string comparison of MAC bytes.
    const a = new TextEncoder().encode(parts[1])
    const b = new TextEncoder().encode(sig)
    let diff = 0
    for (let i = 0; i < b.length; i++) diff |= (a[i] || 0) ^ b[i]
    if (diff !== 0 || a.length !== b.length) return null
    const obj = JSON.parse(new TextDecoder().decode(decodeBase64(parts[0])))
    return /^7656119\d{10}$/.test(obj.steamId) && Number.isFinite(obj.exp) && obj.exp > Date.now()
      ? obj.steamId : null
  } catch { return null }
}
function sessionHeader(req: Request): string {
  return req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "") || ""
}
function cors(req: Request): Headers {
  const headers = new Headers({ "Cache-Control": "no-store", "Vary": "Origin" })
  const origin = req.headers.get("Origin")
  if (origin === appOrigin() || origin === LIVE_ORIGIN || origin === "http://localhost:3000") {
    headers.set("Access-Control-Allow-Origin", origin)
    headers.set("Access-Control-Allow-Headers", "Authorization, Content-Type")
    headers.set("Access-Control-Allow-Methods", "GET, OPTIONS")
  }
  return headers
}
function json(data: unknown, status: number, request: Request): Response {
  const headers = cors(request)
  headers.set("Content-Type", "application/json; charset=utf-8")
  return new Response(JSON.stringify(data), { status, headers })
}
function allowedOrigin(req: Request): boolean {
  const origin = req.headers.get("Origin")
  return !origin || origin === appOrigin() || origin === LIVE_ORIGIN || origin === "http://localhost:3000"
}
function siteOrigin(req: Request): string {
  return new URL(req.url).origin
}

export const login = httpAction(async (_ctx, request) => {
  try {
    if (!allowedOrigin(request)) return new Response("Nepovolený původ", { status: 403 })
    const url=new URL(request.url)
    const destination=steamLoginDestination(url.searchParams.get("next"))
    const client=steamLoginClientParam(url.searchParams.get("client"))
    const state=steamLoginState(rawBase64(crypto.getRandomValues(new Uint8Array(24))),destination,client)
    const callback = siteOrigin(request) + "/steam/callback?state=" + state
    const params = new URLSearchParams({
      "openid.ns": NS,
      "openid.mode": "checkid_setup",
      "openid.return_to": callback,
      "openid.realm": siteOrigin(request) + "/",
      "openid.identity": "http://specs.openid.net/auth/2.0/identifier_select",
      "openid.claimed_id": "http://specs.openid.net/auth/2.0/identifier_select",
    })
    return new Response(null, {
      status: 302,
      headers: {
        Location: OPENID + "?" + params.toString(),
        "Set-Cookie": COOKIE + "=" + state + "; Path=/steam/; Max-Age=600; Secure; HttpOnly; SameSite=Lax",
        "Cache-Control": "no-store",
      },
    })
  } catch { return new Response("Steam přihlášení není nakonfigurováno.", { status: 503 }) }
})

export const callback = httpAction(async (_ctx, request) => {
  const url = new URL(request.url)
  const state = cookieValue(request, COOKIE)
  const incoming = url.searchParams.get("state")
  // Do not honor a return destination unless the original CSRF state cookie matches.
  const trustedState=state && incoming===state ? state : null
  const redirectOrigin=steamLoginClientFromState(trustedState)==="live" ? LIVE_ORIGIN : appOrigin()
  const redirect = new URL(steamLoginReturnPath(trustedState), redirectOrigin)
  let steamId: string | null = null
  if (state && incoming === state && state.length > 20
      && url.searchParams.get("openid.mode") === "id_res"
      && url.searchParams.get("openid.ns") === NS
      && url.searchParams.get("openid.op_endpoint") === OPENID
      && url.searchParams.get("openid.return_to") === siteOrigin(request) + "/steam/callback?state=" + state) {
    const claimed = url.searchParams.get("openid.claimed_id") || ""
    const id = STEAM_ID.exec(claimed)
    if (id && url.searchParams.get("openid.identity") === claimed) {
      const verify = new URLSearchParams()
      for (const [key, value] of url.searchParams) if (key.startsWith("openid.")) verify.set(key, value)
      verify.set("openid.mode", "check_authentication")
      try {
        const response = await fetch(OPENID, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: verify,
          signal: AbortSignal.timeout(10000),
        })
        if (response.ok && /(?:^|\n)is_valid:true(?:\n|$)/.test(await response.text())) steamId = id[1]
      } catch { /* Fail closed. */ }
    }
  }
  if (steamId) {
    // Fragment is never sent to app servers; token is cleared from browser URL on receipt.
    redirect.hash = "steam_session=" + await createSession(steamId)
  } else redirect.searchParams.set("steamLogin", "failed")
  return new Response(null, {
    status: 303,
    headers: {
      Location: redirect.toString(),
      "Set-Cookie": COOKIE + "=; Path=/steam/; Max-Age=0; Secure; HttpOnly; SameSite=Lax",
      "Cache-Control": "no-store",
    },
  })
})

export const me = httpAction(async (_ctx, request) => {
  if (!allowedOrigin(request)) return json({ error: "Nepovolený původ" }, 403, request)
  const steamId = await readSession(sessionHeader(request))
  if (!steamId) return json({ steamId: null }, 401, request)
  return json({ steamId }, 200, request)
})

type WishlistEntry = { appid: number; priority?: number }
type StoreItem = {
  appid?: number
  id?: number
  name?: string
  assets?: { asset_url_format?: string; small_capsule?: string; header?: string }
  best_purchase_option?: { formatted_final_price?: string; final_price_in_cents?: string | number; discount_pct?: number }
}
const MAX_ITEMS = 150
async function metadata(appids: number[]): Promise<Map<number, StoreItem>> {
  const found = new Map<number, StoreItem>()
  for (let i = 0; i < appids.length; i += 50) {
    const ids = appids.slice(i, i + 50)
    const payload = { ids: ids.map(appid => ({ appid })),
      context: { language: "czech", country_code: "CZ", steam_realm: 1 },
      data_request: { include_basic_info: true, include_assets: true, include_best_purchase_option: true } }
    const url = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/?input_json=" + encodeURIComponent(JSON.stringify(payload))
    try {
      const r = await fetch(url, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(10000) })
      if (!r.ok) continue
      const json = await r.json() as { response?: { store_items?: StoreItem[] } }
      for (const item of json.response?.store_items || []) {
        const appid = Number(item.appid ?? item.id)
        if (ids.includes(appid)) found.set(appid, item)
      }
    } catch { /* Keep ID even if metadata unavailable. */ }
  }
  return found
}
function imageUrl(item?: StoreItem): string | null {
  const assets = item?.assets
  if (!assets?.asset_url_format) return null
  const filename = assets.small_capsule || assets.header
  if (!filename) return null
  const path = assets.asset_url_format.replace("\${FILENAME}", filename)
  return /^steam\/apps\/\d+\//.test(path)
    ? "https://shared.fastly.steamstatic.com/store_item_assets/" + path : null
}

export const wishlist = httpAction(async (_ctx, request) => {
  if (!allowedOrigin(request)) return json({ error: "Nepovolený původ" }, 403, request)
  const steamId = await readSession(sessionHeader(request))
  if (!steamId) return json({ error: "Přihlaste se přes Steam." }, 401, request)
  try {
    const url = new URL("https://api.steampowered.com/IWishlistService/GetWishlist/v1/")
    url.searchParams.set("steamid", steamId)
    const response = await fetch(url.toString(), { signal: AbortSignal.timeout(12000) })
    if (!response.ok) return json({ error: "Steam wishlist není dostupný. Zkontrolujte soukromí profilu." }, 502, request)
    const data = await response.json() as { response?: { items?: WishlistEntry[] } }
    if (!Array.isArray(data.response?.items)) {
      return json({ error: "Steam nevrátil veřejně dostupný wishlist. Může být prázdný nebo soukromý." }, 422, request)
    }
    const values = data.response.items.filter(x => Number.isSafeInteger(x.appid) && x.appid > 0)
    const unique = [...new Map(values.map(x => [x.appid, x])).values()]
    const visible = unique.slice(0, MAX_ITEMS)
    const details = await metadata(visible.map(x => x.appid))
    return json({
      steamId, total: unique.length, limited: unique.length > MAX_ITEMS,
      checkedAt: Date.now(), region: "CZ", items: visible.map(x => {
        const d = details.get(x.appid)
        return {
          appid: x.appid, priority: x.priority ?? null,
          name: d?.name || null, image: imageUrl(d),
          price: d?.best_purchase_option?.formatted_final_price || null,
          priceCents: d?.best_purchase_option?.final_price_in_cents != null && Number.isFinite(Number(d.best_purchase_option.final_price_in_cents))
            ? Number(d.best_purchase_option.final_price_in_cents) : null,
          discountPercent: typeof d?.best_purchase_option?.discount_pct === "number"
            ? d.best_purchase_option.discount_pct : null,
          steamUrl: "https://store.steampowered.com/app/" + x.appid + "/",
        }
      }),
    }, 200, request)
  } catch { return json({ error: "Steam je momentálně nedostupný." }, 502, request) }
})

/** Owned library only for verified Steam OpenID session. No arbitrary steamId parameter.
 * Steam Web API key must live in server environment (never in browser).
 */
export const owned = httpAction(async (_ctx, request) => {
  if (!allowedOrigin(request)) return json({error:"Nepovolený původ"},403,request)
  const steamId = await readSession(sessionHeader(request))
  if (!steamId) return json({error:"Přihlaste se přes Steam."},401,request)
  const key=process.env.STEAM_WEB_API_KEY
  if(!key) return json({error:"Import knihovny čeká na serverový Steam Web API klíč. Ruční zadání her zůstává dostupné."},503,request)
  try {
    const url=new URL("https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/")
    url.searchParams.set("key",key)
    url.searchParams.set("steamid",steamId)
    url.searchParams.set("include_appinfo","false")
    url.searchParams.set("include_played_free_games","true")
    const response=await fetch(url.toString(),{signal:AbortSignal.timeout(12000)})
    if(!response.ok)return json({error:"Steam knihovnu nelze načíst. Zkontrolujte nastavení soukromí herních podrobností."},502,request)
    const payload=await response.json() as {response?:{game_count?:number;games?:Array<{appid?:unknown;playtime_forever?:unknown}>}}
    if(!Array.isArray(payload.response?.games))return json({error:"Steam neposkytl veřejné herní podrobnosti nebo knihovna není dostupná."},422,request)
    const games=payload.response.games
      .filter(g=>typeof g.appid==="number" && Number.isSafeInteger(g.appid) && g.appid>0)
      .slice(0,15000)
      .map(g=>({appid:g.appid as number,playtimeMinutes:typeof g.playtime_forever==="number"&&Number.isFinite(g.playtime_forever)
        ?Math.max(0,Math.floor(g.playtime_forever)):0}))
    return json({steamId,games,total:payload.response.game_count??games.length,limited:games.length>=15000},200,request)
  } catch { return json({error:"Steam knihovna je dočasně nedostupná."},502,request) }
})
export const options = httpAction(async (_ctx, request) => {
  const headers = cors(request)
  return new Response(null, { status: 204, headers })
})

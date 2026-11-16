import { localApiUrl } from "./local-catalog"

/** Steam OpenID session arrives in a fragment and is immediately removed from the URL. */
export const STEAM_SESSION_KEY = "gameradar:steam-session"
export const STEAM_ID_KEY = "gameradar:steam-id"

export function rememberSteamId(steamId: string): void {
  if (typeof window !== "undefined" && /^7656119\d{10}$/.test(steamId)) {
    try { window.localStorage.setItem(STEAM_ID_KEY, steamId) } catch { /* Storage can be disabled. */ }
  }
}

export function getRememberedSteamId(): string | null {
  if (typeof window === "undefined") return null
  try {
    const value = window.localStorage.getItem(STEAM_ID_KEY)
    return value && /^7656119\d{10}$/.test(value) ? value : null
  } catch { return null }
}

export function steamLoginUrl(destination: "radar" | "wishlist"): string {
  return localApiUrl(`/steam/login?next=${destination}`)
}

export function getSteamToken(): string | null {
  if (typeof window === "undefined") return null
  const hash = new URLSearchParams(window.location.hash.slice(1))
  const token = hash.get("steam_session")
  if (token) {
    window.sessionStorage.setItem(STEAM_SESSION_KEY, token)
    window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search)
    return token
  }
  return window.sessionStorage.getItem(STEAM_SESSION_KEY)
}

export function clearSteamToken(): void {
  if (typeof window !== "undefined") window.sessionStorage.removeItem(STEAM_SESSION_KEY)
}

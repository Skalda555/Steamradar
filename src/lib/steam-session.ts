import { localApiUrl } from "./local-catalog"

/** Steam OpenID session arrives in a fragment and is immediately removed from the URL. */
export const STEAM_SESSION_KEY = "gameradar:steam-session"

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

import type { Game } from "./types"

/**
 * SteamRadar is a base-game discovery app. Filter known DLC before any
 * route derives recommendation cards, counts, or user-facing search results.
 *
 * Metadata is the strongest evidence. A deliberately conservative title
 * fallback catches common DLC patterns when enrichment is still pending.
 * A missing appType alone is never proof of DLC.
 */
const VERIFIED_DLC_IDS = new Set([
  302101, // Dying Light - Cuisine & Cargo: confirmed via Steam appdetails
  325723, // Dying Light - The Bozak Horde: confirmed via Steam appdetails
  325724, // Dying Light: The Following: Steam Browse type=4
  2868390, // Brotato: Abyssal Terrors: Steam Browse type=4
])

export function isDlc(game: Pick<Game, "appid" | "appType" | "name" | "tags">): boolean {
  const type = game.appType?.toLowerCase()
  if (type === "dlc") return true
  if (VERIFIED_DLC_IDS.has(game.appid)) return true
  if (type === "game") return false
  if (type && type !== "game") return true
  if (game.tags.some((tag) => /^dlc$/i.test(tag))) return true

  // DLC may be marked mid-title, e.g. "Trainz 2019 DLC: Settle and Carlisle".
  // Never infer DLC from the standalone game title "DLC Quest".
  return /\bDLC\s*[:–—-]\s*\S/i.test(game.name)
    || /\s[-–—:]\s*(?:DLC|season pass|expansion pass|expansion pack|ultimate survivor bundle|cosmetic pack|skin pack|soundtrack|artbook)(?:\s|$)/i.test(game.name)
    || /\b(?:season pass|expansion pass|dlc pack|cosmetic pack|skin pack)\b/i.test(game.name)
    || /(?:deluxe|ultimate|gold|collector.s) edition upgrade/i.test(game.name)
}

export function excludeDlc<T extends Pick<Game, "appid" | "appType" | "name" | "tags">>(games: T[]): T[] {
  return games.filter((game) => !isDlc(game))
}

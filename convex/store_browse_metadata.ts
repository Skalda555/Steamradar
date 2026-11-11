/** Strict official Steam Browse metadata used by production enrichment. */
import { buildTagDictionary, normalizeSteamTags } from "./tag_pilot_utils"

export type BrowseMetadataItem = {
  appid?: number
  id?: number
  name?: string
  type?: number
  tags?: unknown
  reviews?: { summary_filtered?: { review_count?: number; percent_positive?: number } }
}
export type VerifiedBrowseMetadata = {
  appid: number
  appType: "game" | "dlc" | "software" | null
  steamTagWeights: ReturnType<typeof normalizeSteamTags>["tags"]
  tags: string[]
  unmappedTagIds: number[]
  reviewCount: number | null
  reviewPercent: number | null
}

export function decodeBrowseType(value: unknown): "game" | "dlc" | "software" | null {
  // Observed official Store Browse types: 0 for base game, 4 for DLC.
  // Never infer that an unrecognized code denotes a base game.
  return value === 0 ? "game" : value === 4 ? "dlc" : value === 6 ? "software" : null
}
export function decodeBrowseMetadata(items: unknown, rawDictionary: unknown): VerifiedBrowseMetadata[] {
  if (!Array.isArray(items)) return []
  const dictionary = buildTagDictionary(rawDictionary)
  const seen = new Set<number>()
  const decoded: VerifiedBrowseMetadata[] = []
  for (const row of items as BrowseMetadataItem[]) {
    const appid = row.appid ?? row.id
    if (!Number.isSafeInteger(appid) || typeof appid !== "number" || appid <= 0 || seen.has(appid)) continue
    seen.add(appid)
    const { tags, unmappedTagIds } = normalizeSteamTags(row.tags, dictionary)
    const summary = row.reviews?.summary_filtered
    const count = summary?.review_count
    const percent = summary?.percent_positive
    const reviewsValid = typeof count === "number" && Number.isSafeInteger(count) && count >= 0
      && typeof percent === "number" && percent >= 0 && percent <= 100
    decoded.push({
      appid, appType: decodeBrowseType(row.type),
      steamTagWeights: tags, tags: tags.map(t=>t.name), unmappedTagIds,
      reviewCount: reviewsValid ? count! : null,
      reviewPercent: reviewsValid ? percent! : null,
    })
  }
  return decoded
}

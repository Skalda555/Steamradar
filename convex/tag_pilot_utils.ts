/** Strict Steam Store tag-ID mapping for an isolated ten-game pilot. */
export type SteamTag = { id: number; name: string; weight: number; rank: number }
export type RawSteamTag = { tagid?: unknown; weight?: unknown }
export type TagMapping = { tagid?: unknown; name?: unknown; english_name?: unknown }

export function buildTagDictionary(input: unknown): Map<number,string> {
  const result = new Map<number,string>()
  if (!Array.isArray(input)) return result
  for (const candidate of input as TagMapping[]) {
    const id = candidate?.tagid
    const label = candidate?.english_name || candidate?.name
    if (typeof id === "number" && Number.isSafeInteger(id) && id > 0
      && typeof label === "string" && label.trim().length > 0 && label.length <= 100) {
      result.set(id, label.trim())
    }
  }
  return result
}

export function normalizeSteamTags(input: unknown, dictionary: Map<number,string>, maximum = 20):
  { tags: SteamTag[]; unmappedTagIds: number[] } {
  if (!Array.isArray(input)) return { tags: [], unmappedTagIds: [] }
  const selected = new Set<number>()
  const tags: SteamTag[] = []
  const unmappedTagIds: number[] = []
  for (const raw of (input as RawSteamTag[]).slice(0, maximum)) {
    const id = raw?.tagid
    const weight = raw?.weight
    if (typeof id !== "number" || !Number.isSafeInteger(id) || id <= 0
      || typeof weight !== "number" || !Number.isFinite(weight)
      || weight < 0 || selected.has(id)) continue
    selected.add(id)
    const name = dictionary.get(id)
    if (!name) { unmappedTagIds.push(id); continue }
    tags.push({ id, name, weight, rank: tags.length + 1 })
  }
  return { tags, unmappedTagIds }
}

export function evaluateTagCoverage(rows: Array<{
  tags: SteamTag[]
  unmappedTagIds: number[]
  status: string
}>) {
  const successful = rows.filter(x=>x.status === "ok" && x.tags.length > 0).length
  const mapped = rows.reduce((n,x)=>n+x.tags.length,0)
  const unmapped = rows.reduce((n,x)=>n+x.unmappedTagIds.length,0)
  return { total: rows.length, successful, mapped, unmapped,
    mappingRate: mapped + unmapped ? mapped / (mapped + unmapped) : 0 }
}

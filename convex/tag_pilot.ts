import { internalAction, internalMutation, internalQuery } from "./_generated/server"
import { internal } from "./_generated/api"
import { v } from "convex/values"
import { buildTagDictionary, normalizeSteamTags, evaluateTagCoverage } from "./tag_pilot_utils"

/**
 * Explicitly bounded, one-off tag pilot. No cron, no changes to games or UI.
 * These ten appids were checked against the current SteamRadar catalogue.
 */
export const PILOT_IDS = [
  1184370, // Pathfinder: Wrath of the Righteous
  1942280, // Brotato
  1903340, // Clair Obscur: Expedition 33
  1562430, // DREDGE
  780310,  // The Riftbreaker
  1989270, // Slay the Princess
  427290,  // Vampyr
  553420,  // TUNIC
  728880,  // Overcooked! 2
  325724,  // Dying Light: The Following (known DLC control)
] as const

type StoreItem = { appid?: number; id?: number; name?: string; tags?: unknown }
type TagResult = {
  appid: number; name: string
  status: "ok" | "missing" | "error"
  tags: Array<{ id: number; name: string; weight: number; rank: number }>
  unmappedTagIds: number[]
  checkedAt: number
  source: string
  error?: string
}
const SOURCE = "steam-store-browse+steam-store-taglist-en"
const API = "https://api.steampowered.com"

async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(12000) })
  if (!response.ok) throw new Error("Steam API HTTP " + response.status)
  return response.json()
}

export const savePilot = internalMutation({
  args: {
    rows: v.array(v.object({
      appid: v.number(), name: v.string(),
      status: v.union(v.literal("ok"), v.literal("missing"), v.literal("error")),
      tags: v.array(v.object({
        id: v.number(), name: v.string(), weight: v.number(), rank: v.number(),
      })),
      unmappedTagIds: v.array(v.number()), checkedAt: v.number(),
      source: v.string(), error: v.optional(v.string()),
    })),
  },
  handler: async (ctx, { rows }) => {
    const allowed = new Set<number>(PILOT_IDS)
    if (rows.length !== PILOT_IDS.length ||
        new Set(rows.map(x => x.appid)).size !== PILOT_IDS.length ||
        rows.some(x => !allowed.has(x.appid))) throw new Error("Pilot must contain exactly 10 approved App IDs.")
    for (const row of rows) {
      const prior = await ctx.db.query("tagPilotResults")
        .withIndex("by_appid", q => q.eq("appid", row.appid)).unique()
      if (prior) await ctx.db.patch(prior._id, row)
      else await ctx.db.insert("tagPilotResults", row)
    }
    return rows.length
  },
})

export const pilotReport = internalQuery({
  args: {},
  handler: async ctx => {
    const rows = await ctx.db.query("tagPilotResults").collect()
    const filtered = rows.filter(r => (PILOT_IDS as readonly number[]).includes(r.appid))
      .sort((a,b) => PILOT_IDS.indexOf(a.appid as typeof PILOT_IDS[number]) -
        PILOT_IDS.indexOf(b.appid as typeof PILOT_IDS[number]))
    return {
      ...evaluateTagCoverage(filtered),
      rows: filtered.map(r => ({
        appid: r.appid, name: r.name, status: r.status,
        tags: r.tags, unmappedTagIds: r.unmappedTagIds, error: r.error,
        checkedAt: r.checkedAt, source: r.source,
      })),
    }
  },
})

export const runPilot = internalAction({
  args: {},
  handler: async ctx => {
    // One Store Browse batch (10 games) and one Steam tag dictionary request.
    // If a tag is not in the dictionary, resolve only those IDs, once.
    const input = {
      ids: PILOT_IDS.map(appid => ({ appid })),
      context: { language: "english", country_code: "CZ", steam_realm: 1 },
      data_request: { include_basic_info: true, include_tag_count: 20 },
    }
    const [itemsData, dictionaryData] = await Promise.all([
      fetchJson(API + "/IStoreBrowseService/GetItems/v1/?input_json=" +
        encodeURIComponent(JSON.stringify(input))),
      fetchJson(API + "/IStoreService/GetTagList/v1/?language=english"),
    ]) as [{response?: {store_items?: StoreItem[]}},
           {response?: {tags?: unknown[]}}]
    const items = itemsData.response?.store_items
    const names = dictionaryData.response?.tags
    if (!Array.isArray(items) || !Array.isArray(names)) throw new Error("Steam response has no item list or tag dictionary.")
    const dictionary = buildTagDictionary(names)
    const itemById = new Map<number,StoreItem>()
    for (const item of items) {
      const id = item.appid ?? item.id
      if (typeof id === "number" && PILOT_IDS.includes(id as typeof PILOT_IDS[number]))
        itemById.set(id, item)
    }
    let unresolved = new Set<number>()
    for (const item of itemById.values()) {
      for (const id of normalizeSteamTags(item.tags, dictionary).unmappedTagIds) unresolved.add(id)
    }
    if (unresolved.size) {
      const keys = [...unresolved].slice(0, 200)
      const query = new URLSearchParams({language: "english"})
      keys.forEach((tagid,i) => query.set("tagids[" + i + "]", String(tagid)))
      const data = (await fetchJson(API + "/IStoreService/GetLocalizedNameForTags/v1/?" + query)) as { response?: { tags?: unknown[] } }
      for (const [id,name] of buildTagDictionary(data.response?.tags).entries()) dictionary.set(id,name)
    }
    const now = Date.now()
    const rows: TagResult[] = PILOT_IDS.map(appid => {
      const item = itemById.get(appid)
      const normalized = normalizeSteamTags(item?.tags, dictionary)
      return {
        appid,
        name: item?.name || "Steam App " + appid,
        status: !item ? "missing" : normalized.tags.length ? "ok" : "missing",
        tags: normalized.tags,
        unmappedTagIds: normalized.unmappedTagIds,
        checkedAt: now,
        source: SOURCE,
      }
    })
    await ctx.runMutation(internal.tag_pilot.savePilot, { rows })
    return {
      ...evaluateTagCoverage(rows),
      checkedAppids: rows.map(row=>row.appid),
      steamItemResponses: itemById.size,
      // No game-price or production-game mutations in this action.
      productionGamesUpdated: 0,
    }
  },
})

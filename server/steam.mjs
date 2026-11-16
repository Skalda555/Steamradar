const USER_AGENT = "SteamRadar/1.0 (personal deal catalog; low-volume client)"
const SEARCH_URL = "https://store.steampowered.com/search/results/"
const BROWSE_URL = "https://api.steampowered.com/IStoreBrowseService/GetItems/v1/"
const TAGS_URL = "https://api.steampowered.com/IStoreService/GetTagList/v1/?language=english"

export function parseSalePage(html) {
  const rows = []
  const anchors = String(html).matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)
  for (const [, attributes, content] of anchors) {
    const source = `${attributes}\n${content}`
    const href = attr(attributes, "href")
    const product = href?.match(/^https:\/\/store\.steampowered\.com\/(app|sub|bundle)\/(\d+)(?:\/|\?|$)/i)
    if (!product) continue
    const kind = product[1].toLowerCase()
    const pathId = Number(product[2])
    const appid = kind === "app" ? positiveId(attr(attributes, "data-ds-appid")) ?? pathId : null
    const packageId = kind === "sub" ? positiveId(attr(attributes, "data-ds-packageid")) ?? pathId : null
    const bundleId = kind === "bundle" ? positiveId(attr(attributes, "data-ds-bundleid")) ?? pathId : null
    const id = appid ?? packageId ?? bundleId
    const name = text(content.match(/<span class="title">([\s\S]*?)<\/span>/i)?.[1] ?? "")
    if (!id || !name) continue
    const finalText = text(content.match(/<div class="discount_final_price">([\s\S]*?)<\/div>/i)?.[1] ?? "") || null
    const initialText = text(content.match(/<div class="discount_original_price">([\s\S]*?)<\/div>/i)?.[1] ?? "") || null
    const tooltip = decodeEntities(source.match(/data-tooltip-html="([^"]+)"/i)?.[1] ?? "")
    const review = tooltip.match(/(\d+)\s*%\s*(?:of\s*)?(?:the\s*)?(?:\w+\s*)?reviews?\s*(?:are\s*)?(?:positive)?\s*\(?([\d\s,.]+)\)?/i)
      ?? tooltip.match(/(\d+)\s*%\s*(?:z|z celkem)\s*([\d\s,.]+)/i)
    const release = text(content.match(/<div class="search_released responsive_secondrow">([\s\S]*?)<\/div>/i)?.[1] ?? "") || null
    const platforms = [...new Set([...content.matchAll(/platform_img (win|mac|linux)/g)].map((match) => match[1]))]
    const image = content.match(/<div class="search_capsule"><img src="([^"]+)"/i)?.[1] ?? null
    const discountText = source.match(/data-discount="(\d+)"/i)?.[1]
    const discount = discountText === undefined ? 0 : Number(discountText)
    const priceFinalRaw = source.match(/data-price-final="(\d+)"/i)?.[1]
    rows.push({
      productKey: `${kind}:${id}`,
      appid,
      packageId: packageId ?? bundleId,
      productType: kind === "sub" ? "package" : kind === "bundle" ? "bundle" : "unknown",
      name,
      headerImage: image,
      steamUrl: href,
      currency: currency(finalText) ?? currency(initialText),
      priceInitialCents: parsePrice(initialText),
      priceFinalCents: priceFinalRaw ? Number(priceFinalRaw) : parsePrice(finalText),
      discountPercent: Number.isFinite(discount) ? Math.max(0, Math.min(100, discount)) : 0,
      reviewPercent: review ? Number(review[1]) : null,
      reviewCount: review ? Number(review[2].replace(/[^\d]/g, "")) : null,
      releaseYear: release?.match(/\b(19|20)\d{2}\b/) ? Number(release.match(/\b(19|20)\d{2}\b/)[0]) : null,
      platforms,
    })
  }
  return rows
}

export function decodeStoreType(value) {
  return ({ 0: "game", 1: "demo", 2: "mod", 3: "video", 4: "dlc", 5: "guide", 6: "software", 7: "music", 10: "hardware", 11: "music" })[value] ?? "unknown"
}

export function normalizeGenres(tags) {
  const mapping = new Map([
    ["Action RPG", "action_rpg"], ["Adventure", "adventure"], ["Casual", "casual"],
    ["CRPG", "crpg"], ["Early Access", "early_access"], ["Exploration", "exploration"],
    ["Free to Play", "free_to_play"], ["Grand Strategy", "grand_strategy"],
    ["Indie", "indie"], ["Management", "management"], ["Massively Multiplayer", "mmo"],
    ["Open World", "open_world"], ["RPG", "rpg"], ["Racing", "racing"],
    ["Real Time Strategy", "rts"], ["Simulation", "simulation"], ["Souls-like", "soulslike"],
    ["Sports", "sports"], ["Squad-Based Tactics", "squad_tactics"], ["Strategy", "strategy"],
    ["Survival", "survival"], ["Tactical RPG", "tactical_rpg"],
    ["Turn-Based Combat", "turn_based_tactics"], ["Turn-Based Strategy", "turn_based_strategy"],
    ["Turn-Based Tactics", "turn_based_tactics"], ["Visual Novel", "visual_novel"],
  ])
  return [...new Set(tags.map((tag) => mapping.get(tag)).filter(Boolean))]
}

export function decodeMetadata(items, dictionary) {
  const names = new Map((Array.isArray(dictionary) ? dictionary : [])
    .filter((tag) => Number.isSafeInteger(tag?.tagid) && typeof (tag.english_name ?? tag.name) === "string")
    .map((tag) => [tag.tagid, tag.english_name ?? tag.name]))
  return new Map((Array.isArray(items) ? items : []).flatMap((item) => {
    const appid = item?.appid ?? item?.id
    if (!Number.isSafeInteger(appid) || appid <= 0) return []
    const rawTags = Array.isArray(item.tags) ? item.tags.slice(0, 20) : []
    const steamTagWeights = []
    for (const raw of rawTags) {
      if (!Number.isSafeInteger(raw?.tagid) || !Number.isFinite(raw?.weight)) continue
      const name = names.get(raw.tagid)
      if (!name) continue
      steamTagWeights.push({ id: raw.tagid, name, weight: raw.weight, rank: steamTagWeights.length + 1 })
    }
    const summary = item.reviews?.summary_filtered ?? item.basic_info?.reviews?.summary_filtered
    const reviewCount = Number.isSafeInteger(summary?.review_count) ? summary.review_count : null
    const reviewPercent = Number.isFinite(summary?.percent_positive) ? summary.percent_positive : null
    const basic = item.basic_info ?? {}
    return [[appid, {
      appType: decodeStoreType(item.type),
      tags: steamTagWeights.map((tag) => tag.name),
      steamTagWeights,
      genres: normalizeGenres(steamTagWeights.map((tag) => tag.name)),
      reviewCount,
      reviewPercent,
      categories: normalizeCategories(basic.categories),
      isFree: basic.is_free === true,
      metacriticScore: Number.isInteger(basic.metacritic?.score) ? basic.metacritic.score : null,
    }]]
  }))
}

export function createSteamClient({ onRequest = () => {}, gapMs = 1000, fetchImpl = fetch, maxRetries = 3 } = {}) {
  let lastRequestAt = 0
  let requestCount = 0
  async function requestJson(url) {
    for (let attempt = 0; ; attempt += 1) {
      const wait = Math.max(0, gapMs - (Date.now() - lastRequestAt))
      if (wait) await new Promise((resolve) => setTimeout(resolve, wait))
      lastRequestAt = Date.now()
      requestCount += 1
      onRequest(url)
      try {
        const response = await fetchImpl(url, {
          headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
          signal: AbortSignal.timeout(15000),
        })
        if (response.ok) return await response.json()
        if (attempt >= maxRetries || (response.status < 500 && response.status !== 429)) {
          throw new Error(`Steam API returned HTTP ${response.status}`)
        }
      } catch (error) {
        if (attempt >= maxRetries || (error instanceof Error && /HTTP 4\d\d/.test(error.message) && !/HTTP 429/.test(error.message))) throw error
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(8000, 500 * 2 ** attempt)))
    }
  }
  return {
    getRequestCount() { return requestCount },
    async fetchSalePage(start, count) {
      const url = `${SEARCH_URL}?query&start=${start}&count=${count}&specials=1&infinite=1&cc=cz&l=czech`
      const payload = await requestJson(url)
      return {
        totalCount: Number.isSafeInteger(payload.total_count) ? payload.total_count : null,
        rows: parseSalePage(payload.results_html ?? ""),
      }
    },
    async fetchRadarPage(start, count) {
      const url = `${SEARCH_URL}?query&start=${start}&count=${count}&infinite=1&cc=cz&l=english&category1=998`
      const payload = await requestJson(url)
      return {
        totalCount: Number.isSafeInteger(payload.total_count) ? payload.total_count : null,
        rows: parseSalePage(payload.results_html ?? ""),
      }
    },
    async fetchMetadata(appids) {
      if (!appids.length) return []
      const input = {
        ids: appids.map((appid) => ({ appid })),
        context: { language: "english", country_code: "CZ", steam_realm: 1 },
        data_request: { include_basic_info: true, include_tag_count: 20, include_reviews: true },
      }
      const url = `${BROWSE_URL}?input_json=${encodeURIComponent(JSON.stringify(input))}`
      const result = await requestJson(url)
      return result.response?.store_items ?? []
    },
    async fetchTagDictionary() {
      const result = await requestJson(TAGS_URL)
      return result.response?.tags ?? []
    },
  }
}

function normalizeCategories(input) {
  if (!Array.isArray(input)) return []
  const keys = new Set()
  for (const item of input) {
    const value = typeof item === "string" ? item : item?.description ?? item?.name ?? ""
    if (/single.player/i.test(value)) keys.add("single_player")
    if (/multi.player/i.test(value)) keys.add("multiplayer")
    if (/co.op/i.test(value)) keys.add("coop")
    if (/pvp/i.test(value)) keys.add("pvp")
    if (/early access/i.test(value)) keys.add("early_access")
    if (/vr/i.test(value)) keys.add("vr")
  }
  return [...keys]
}

function attr(attributes, name) {
  const match = attributes.match(new RegExp(`\\b${name}="([^"]*)"`, "i"))
  return match?.[1] ?? null
}

function positiveId(value) {
  const id = Number(value)
  return Number.isSafeInteger(id) && id > 0 ? id : null
}

function text(value) {
  return decodeEntities(String(value).replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim()
}

function decodeEntities(value) {
  return value.replace(/&lt;/g, "<").replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
}

function currency(value) {
  if (!value) return null
  if (value.includes("€")) return "EUR"
  if (value.includes("Kč")) return "CZK"
  if (value.includes("$")) return "USD"
  if (value.includes("£")) return "GBP"
  return null
}

function parsePrice(value) {
  if (!value) return null
  const normalized = value.replace(/[^\d,.\s]/g, "").replace(/\s/g, "")
  const separator = Math.max(normalized.lastIndexOf(","), normalized.lastIndexOf("."))
  const fractional = separator >= 0 && normalized.length - separator - 1 === 2
  const whole = (fractional ? normalized.slice(0, separator) : normalized).replace(/\D/g, "")
  const cents = fractional ? normalized.slice(separator + 1) : "0"
  return whole ? Number(whole) * 100 + Number(cents) : null
}

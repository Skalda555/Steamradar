/**
 * Steam Store data adapters.
 *
 * Sources (all public, official Steam endpoints, no anti-bot bypass, no
 * third-party key resellers):
 *  - https://store.steampowered.com/search/results/  (store search, JSON wrapper)
 *  - https://store.steampowered.com/api/appdetails   (official store app details)
 *  - https://steamspy.com/api.php                    (Steam user tags + review split)
 *
 * The store search endpoint returns an HTML fragment. We read only the public
 * listing fields (appid, prices, review summary, platforms, release date) with a
 * single request per page, keep the request rate low and never touch SteamDB or
 * any protected endpoint.
 */

export const REGION = "cz"
export const LANGUAGE = "czech"
export const USER_AGENT =
  "SteamRadar/1.0 (personal Steam deal discovery; low-volume store API client)"

export type ParsedRow = {
  appid: number
  name: string
  headerImage: string | null
  steamUrl: string
  currency: string | null
  priceInitial: number | null
  priceFinal: number | null
  priceInitialText: string | null
  priceFinalText: string | null
  discountPercent: number
  reviewPercent: number | null
  reviewCount: number | null
  reviewLabel: string | null
  releaseDateText: string | null
  releaseYear: number | null
  platforms: string[]
}

export type AppDetails = {
  genreIds: string[]
  genres: string[]
  genreLabels: string[]
  categories: string[]
  shortDescription: string | null
  developers: string[]
  publishers: string[]
  appType: string | null
  isFree: boolean
  releaseDateText: string | null
  releaseYear: number | null
  platforms: string[]
  headerImage: string | null
  currency: string | null
  priceInitial: number | null
  priceFinal: number | null
  priceInitialText: string | null
  priceFinalText: string | null
  discountPercent: number | null
  metacriticScore: number | null
}

export type SteamSpyDetails = {
  tags: string[]
  reviewPercent: number | null
  reviewCount: number | null
}

/* ------------------------------------------------------------------ */
/* Genre normalization                                                 */
/* ------------------------------------------------------------------ */

/** Steam genre id -> stable key. Ids are locale independent. */
const GENRE_BY_ID: Record<string, string> = {
  "1": "action",
  "2": "strategy",
  "3": "rpg",
  "4": "casual",
  "9": "racing",
  "18": "sports",
  "23": "indie",
  "25": "adventure",
  "28": "simulation",
  "37": "free_to_play",
  "70": "early_access",
  "74": "mmo",
}

/** Steam user tag -> stable key, used for finer preference matching. */
const GENRE_BY_TAG: Record<string, string> = {
  RPG: "rpg",
  "Tactical RPG": "tactical_rpg",
  "Turn-Based Tactics": "turn_based_tactics",
  "Turn-Based Strategy": "turn_based_strategy",
  "Turn-Based Combat": "turn_based_tactics",
  CRPG: "crpg",
  "Squad-Based Tactics": "squad_tactics",
  "Action RPG": "action_rpg",
  Strategy: "strategy",
  "Grand Strategy": "grand_strategy",
  "Real Time Strategy": "rts",
  "Management": "management",
  Simulation: "simulation",
  Adventure: "adventure",
  "Open World": "open_world",
  Survival: "survival",
  "Souls-like": "soulslike",
  Roguelike: "roguelike",
  "Early Access": "early_access",
  "Free to Play": "free_to_play",
  "Massively Multiplayer": "mmo",
  "Story Rich": "story_rich",
  Exploration: "exploration",
  "Text-Based": "text_heavy",
}

export function normalizeGenres(genreIds: string[], tags: string[]): {
  genres: string[]
  genreLabels: string[]
} {
  const keys = new Set<string>()
  for (const id of genreIds) {
    const key = GENRE_BY_ID[id]
    if (key) keys.add(key)
  }
  for (const tag of tags) {
    const key = GENRE_BY_TAG[tag]
    if (key) keys.add(key)
  }
  const labels: Record<string, string> = {
    action: "Akční",
    strategy: "Strategie",
    rpg: "RPG",
    casual: "Casual",
    racing: "Závodní",
    sports: "Sportovní",
    indie: "Indie",
    adventure: "Adventury",
    simulation: "Simulátory",
    free_to_play: "Free to play",
    early_access: "Early Access",
    mmo: "MMO",
    tactical_rpg: "Taktické RPG",
    turn_based_tactics: "Tahové taktiky",
    turn_based_strategy: "Tahové strategie",
    crpg: "CRPG",
    squad_tactics: "Týmové taktiky",
    action_rpg: "Akční RPG",
    grand_strategy: "Grand strategie",
    rts: "RTS",
    management: "Strategický management",
    open_world: "Otevřený svět",
    survival: "Survival",
    soulslike: "Soulslike",
    roguelike: "Roguelike",
    story_rich: "Příběhové",
    exploration: "Průzkum",
    text_heavy: "Textově náročné",
  }
  const genres = [...keys]
  return { genres, genreLabels: genres.map((g) => labels[g] ?? g) }
}

/* ------------------------------------------------------------------ */
/* HTML helpers                                                        */
/* ------------------------------------------------------------------ */

function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
}

function stripTags(value: string): string {
  return decodeEntities(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim()
}

function currencyFromText(text: string | null): string | null {
  if (!text) return null
  if (text.includes("€")) return "EUR"
  if (text.includes("Kč")) return "CZK"
  if (text.includes("$")) return "USD"
  if (text.includes("£")) return "GBP"
  return null
}

/** "47,99€" -> 4799, "1 199,00 Kč" -> 119900 */
export function parsePriceCents(text: string | null): number | null {
  if (!text) return null
  const cleaned = text.replace(/[^\d,.\s]/g, "").trim()
  if (!cleaned) return null
  const normalized = cleaned.replace(/\s/g, "")
  const comma = normalized.lastIndexOf(",")
  const dot = normalized.lastIndexOf(".")
  let decimalSep = -1
  if (comma > dot) decimalSep = comma
  else if (dot > comma) decimalSep = dot
  const hasFraction = decimalSep >= 0 && normalized.length - decimalSep - 1 === 2
  const integerPart = hasFraction ? normalized.slice(0, decimalSep) : normalized
  const fractionPart = hasFraction ? normalized.slice(decimalSep + 1) : ""
  const integerDigits = integerPart.replace(/[^\d]/g, "")
  if (!integerDigits) return null
  return Number(integerDigits) * 100 + Number(fractionPart || "0")
}

/* ------------------------------------------------------------------ */
/* Store search listing                                                */
/* ------------------------------------------------------------------ */

export function parseSearchPage(html: string): ParsedRow[] {
  const chunks = html.split('<a href="https://store.steampowered.com/app/').slice(1)
  const rows: ParsedRow[] = []

  for (const chunk of chunks) {
    const appidMatch = chunk.match(/data-ds-appid="(\d+)"/)
    if (!appidMatch) continue
    const appid = Number(appidMatch[1])

    const titleMatch = chunk.match(/<span class="title">([\s\S]*?)<\/span>/)
    if (!titleMatch) continue
    const name = stripTags(titleMatch[1])
    if (!name) continue

    const imageMatch = chunk.match(/<div class="search_capsule"><img src="([^"]+)"/)
    const discountMatch = chunk.match(/data-discount="(\d+)"/)
    const finalMatch = chunk.match(/<div class="discount_final_price">([\s\S]*?)<\/div>/)
    const originalMatch = chunk.match(/<div class="discount_original_price">([\s\S]*?)<\/div>/)
    const releaseMatch = chunk.match(
      /<div class="search_released responsive_secondrow">\s*([\s\S]*?)\s*<\/div>/,
    )
    const reviewMatch = chunk.match(/data-tooltip-html="([^"]+)"/)

    const priceFinalText = finalMatch ? stripTags(finalMatch[1]) : null
    const priceInitialText = originalMatch ? stripTags(originalMatch[1]) : null
    const currency = currencyFromText(priceFinalText) ?? currencyFromText(priceInitialText)

    let reviewPercent: number | null = null
    let reviewCount: number | null = null
    let reviewLabel: string | null = null
    if (reviewMatch) {
      const tooltip = decodeEntities(reviewMatch[1])
      const percentMatch = tooltip.match(/(\d+)\s*%\s*z\s*([\d\s.,]+)/i)
      if (percentMatch) {
        reviewPercent = Number(percentMatch[1])
        const count = Number(percentMatch[2].replace(/[^\d]/g, ""))
        reviewCount = Number.isFinite(count) ? count : null
      }
      const firstLine = tooltip.split(/<br\s*\/?>/i)[0]
      if (firstLine && !/%/.test(firstLine)) reviewLabel = firstLine.trim()
    }

    const platforms: string[] = []
    const platformMatches = chunk.matchAll(/platform_img (win|mac|linux)/g)
    for (const match of platformMatches) {
      if (!platforms.includes(match[1])) platforms.push(match[1])
    }

    const releaseDateText = releaseMatch ? stripTags(releaseMatch[1]) : null
    const yearMatch = releaseDateText?.match(/(\d{4})/)

    const priceFinalRaw = chunk.match(/data-price-final="(\d+)"/)

    rows.push({
      appid,
      name,
      headerImage: imageMatch ? imageMatch[1] : null,
      steamUrl: `https://store.steampowered.com/app/${appid}/`,
      currency,
      priceInitial: parsePriceCents(priceInitialText),
      priceFinal: priceFinalRaw
        ? Number(priceFinalRaw[1])
        : parsePriceCents(priceFinalText),
      priceInitialText,
      priceFinalText,
      discountPercent: discountMatch ? Number(discountMatch[1]) : 0,
      reviewPercent,
      reviewCount,
      reviewLabel,
      releaseDateText,
      releaseYear: yearMatch ? Number(yearMatch[1]) : null,
      platforms,
    })
  }

  return rows
}

export async function fetchSearchPage(
  start: number,
  count: number,
): Promise<{ totalCount: number | null; rows: ParsedRow[] }> {
  const url =
    `https://store.steampowered.com/search/results/?query&start=${start}&count=${count}` +
    `&specials=1&infinite=1&cc=${REGION}&l=${LANGUAGE}`

  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
  })
  if (!response.ok) {
    throw new Error(`Steam search HTTP ${response.status}`)
  }
  const payload = (await response.json()) as {
    results_html?: string
    total_count?: number
  }
  const html = payload.results_html ?? ""
  return {
    totalCount: typeof payload.total_count === "number" ? payload.total_count : null,
    rows: parseSearchPage(html),
  }
}

/* ------------------------------------------------------------------ */
/* App details                                                         */
/* ------------------------------------------------------------------ */

type RawAppDetails = {
  type?: string
  metacritic?: { score?: number; url?: string }
  name?: string
  is_free?: boolean
  header_image?: string
  short_description?: string
  developers?: string[]
  publishers?: string[]
  platforms?: Record<string, boolean>
  genres?: { id: string; description: string }[]
  categories?: { id: number; description: string }[]
  release_date?: { date?: string }
  price_overview?: {
    currency: string
    initial: number
    final: number
    discount_percent: number
    initial_formatted?: string
    final_formatted?: string
  }
}

/** Maps Steam category descriptions to stable keys for exclusion filters. */
const CATEGORY_KEYWORDS: { key: string; patterns: RegExp[] }[] = [
  { key: "single_player", patterns: [/single/i, /jednoho hráče/i] },
  { key: "multiplayer", patterns: [/multi-player/i, /více hráčů/i] },
  { key: "coop", patterns: [/co-op/i, /spolupráce/i] },
  { key: "pvp", patterns: [/pvp/i] },
  { key: "vr", patterns: [/vr/i] },
  { key: "early_access", patterns: [/early access/i] },
]

export function normalizeCategories(descriptions: string[]): string[] {
  const keys = new Set<string>()
  for (const description of descriptions) {
    for (const rule of CATEGORY_KEYWORDS) {
      if (rule.patterns.some((pattern) => pattern.test(description))) keys.add(rule.key)
    }
  }
  return [...keys]
}

export async function fetchAppDetails(appid: number): Promise<AppDetails | null> {
  const filters = [
    "genres",
    "categories",
    "basic",
    "release_date",
    "developers",
    "publishers",
    "type",
    "platforms",
    "price_overview",
    "is_free",
    "header_image",
    "metacritic",
  ].join(",")
  const url = `https://store.steampowered.com/api/appdetails?appids=${appid}&cc=${REGION}&l=${LANGUAGE}&filters=${filters}`

  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
  })
  if (!response.ok) throw new Error(`Steam appdetails HTTP ${response.status}`)
  const payload = (await response.json()) as Record<
    string,
    { success?: boolean; data?: RawAppDetails }
  >
  const entry = payload[String(appid)]
  if (!entry?.success || !entry.data) return null
  const data = entry.data

  const platforms: string[] = []
  if (data.platforms?.windows) platforms.push("win")
  if (data.platforms?.mac) platforms.push("mac")
  if (data.platforms?.linux) platforms.push("linux")

  const price = data.price_overview
  const releaseDateText = data.release_date?.date ?? null
  const yearMatch = releaseDateText?.match(/(\d{4})/)

  return {
    genreIds: (data.genres ?? []).map((genre) => String(genre.id)),
    genres: [],
    genreLabels: [],
    categories: normalizeCategories((data.categories ?? []).map((c) => c.description)),
    shortDescription: data.short_description ?? null,
    developers: data.developers ?? [],
    publishers: data.publishers ?? [],
    appType: data.type ?? null,
    isFree: Boolean(data.is_free),
    releaseDateText,
    releaseYear: yearMatch ? Number(yearMatch[1]) : null,
    platforms,
    headerImage: data.header_image ?? null,
    currency: price?.currency ?? null,
    priceInitial: price ? price.initial : null,
    priceFinal: price ? price.final : null,
    priceInitialText: price?.initial_formatted || null,
    priceFinalText: price?.final_formatted || null,
    discountPercent: price ? price.discount_percent : null,
    metacriticScore: Number.isInteger(data.metacritic?.score) && data.metacritic!.score! >= 0 && data.metacritic!.score! <= 100
      ? data.metacritic!.score! : null,
  }
}

/* ------------------------------------------------------------------ */
/* SteamSpy: Steam user tags + review split                            */
/* ------------------------------------------------------------------ */

export async function fetchSteamSpy(appid: number): Promise<SteamSpyDetails | null> {
  const url = `https://steamspy.com/api.php?request=appdetails&appid=${appid}`
  const response = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
  })
  if (!response.ok) return null
  const payload = (await response.json()) as {
    tags?: Record<string, number>
    positive?: number
    negative?: number
  }
  const tags = payload.tags ? Object.keys(payload.tags) : []
  const positive = typeof payload.positive === "number" ? payload.positive : 0
  const negative = typeof payload.negative === "number" ? payload.negative : 0
  const total = positive + negative
  return {
    tags,
    reviewPercent: total > 0 ? Math.round((positive / total) * 100) : null,
    reviewCount: total > 0 ? total : null,
  }
}

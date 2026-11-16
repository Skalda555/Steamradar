const priceFormatters = new Map<string, Intl.NumberFormat>()

export type ExchangeRates = {
  rates: Record<string, number>
  rateDate: string
  source: string
  stale: boolean
}

export function formatPrice(
  cents: number | null,
  currency: string | null,
  fallbackText?: string | null,
): string {
  if (cents === null || cents === undefined) return fallbackText || "Cena nedostupná"
  const code = currency ?? "EUR"
  let formatter = priceFormatters.get(code)
  if (!formatter) {
    try {
      formatter = new Intl.NumberFormat("cs-CZ", { style: "currency", currency: code })
    } catch {
      formatter = new Intl.NumberFormat("cs-CZ", { minimumFractionDigits: 2 })
    }
    priceFormatters.set(code, formatter)
  }
  return formatter.format(cents / 100)
}

export function formatPricePair(
  cents: number | null,
  currency: string | null,
  exchangeRates: ExchangeRates | null,
  fallbackText?: string | null,
): { primary: string; secondary: string | null; title: string | null } {
  const primary = currency
    ? formatPrice(cents, currency, fallbackText)
    : fallbackText || (cents === null || cents === undefined
      ? "Cena nedostupná"
      : `${new Intl.NumberFormat("cs-CZ", { minimumFractionDigits: 2 }).format(cents / 100)} (měna neuvedena)`)
  if (cents === null || cents === undefined) return { primary, secondary: null, title: null }
  if (!currency) return { primary, secondary: "Přepočet CZK/EUR není dostupný", title: null }
  if (!exchangeRates) return { primary, secondary: "Přepočet CZK/EUR není dostupný", title: null }

  const code = (currency ?? "EUR").toUpperCase()
  const czkRate = exchangeRates.rates[code]
  const eurRate = exchangeRates.rates.EUR
  if (!Number.isFinite(czkRate) || czkRate <= 0 || !Number.isFinite(eurRate) || eurRate <= 0) {
    return { primary, secondary: "Přepočet CZK/EUR není dostupný", title: null }
  }

  const amount = cents / 100
  const czkCents = Math.round(amount * czkRate * 100)
  const eurCents = Math.round(amount * czkRate / eurRate * 100)
  const secondary = code === "EUR"
    ? `≈ ${formatPrice(czkCents, "CZK")}`
    : code === "CZK"
      ? `≈ ${formatPrice(eurCents, "EUR")}`
      : `≈ ${formatPrice(eurCents, "EUR")} · ${formatPrice(czkCents, "CZK")}`
  const freshness = exchangeRates.stale ? " (poslední dostupný kurz)" : ""
  return {
    primary,
    secondary,
    title: `Orientační přepočet kurzem ${exchangeRates.source} ze dne ${exchangeRates.rateDate}${freshness}.`,
  }
}

export function formatNumber(value: number | null): string {
  if (value === null || value === undefined) return "neuvedeno"
  return new Intl.NumberFormat("cs-CZ").format(value)
}

export function formatDateTime(timestamp: number | null): string {
  if (!timestamp) return "zatím nikdy"
  return new Intl.DateTimeFormat("cs-CZ", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(timestamp))
}

export function formatRelative(timestamp: number | null): string {
  if (!timestamp) return "zatím nikdy"
  const diff = Date.now() - timestamp
  const minutes = Math.round(diff / 60000)
  if (minutes < 1) return "právě teď"
  if (minutes < 60) return `před ${minutes} min`
  const hours = Math.round(minutes / 60)
  if (hours < 24) return `před ${hours} h`
  const days = Math.round(hours / 24)
  return `před ${days} dny`
}

export const PLATFORM_LABELS: Record<string, string> = {
  win: "Windows",
  mac: "macOS",
  linux: "Linux",
}

export function formatPlatforms(platforms: string[]): string {
  if (platforms.length === 0) return "neuvedeno"
  return platforms.map((platform) => PLATFORM_LABELS[platform] ?? platform).join(", ")
}

export function currencyLabel(currency: string | null): string {
  if (!currency) return "Měna neuvedena"
  return currency
}

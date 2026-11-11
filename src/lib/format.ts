const priceFormatters = new Map<string, Intl.NumberFormat>()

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

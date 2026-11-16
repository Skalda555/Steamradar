import { formatPricePair } from "../lib/format"
import { useExchangeRates } from "../lib/exchange-rates"

export function PriceDisplay({
  cents,
  currency,
  fallbackText,
  className = "",
  secondaryClassName = "text-[0.78em] font-normal text-muted-foreground",
}: {
  cents: number | null
  currency: string | null
  fallbackText?: string | null
  className?: string
  secondaryClassName?: string
}) {
  const exchangeRates = useExchangeRates()
  const pair = formatPricePair(cents, currency, exchangeRates, fallbackText)
  const conversion = pair.secondary?.startsWith("≈") ? pair.secondary : null
  return <span className={`inline-flex flex-col leading-tight ${className}`}>
    <span>{pair.primary}</span>
    {conversion ? <span className={secondaryClassName} title={pair.title ?? undefined}>{conversion}</span> : null}
  </span>
}

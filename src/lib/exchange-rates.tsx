import { createContext, useContext, useEffect, useState, type ReactNode } from "react"
import { localApiJson } from "./local-api"
import type { ExchangeRates } from "./format"

const ExchangeRatesContext = createContext<ExchangeRates | null>(null)

export function ExchangeRatesProvider({ children }: { children: ReactNode }) {
  const [exchangeRates, setExchangeRates] = useState<ExchangeRates | null>(null)

  useEffect(() => {
    let active = true
    const delays = [0, 500, 1500]
    void (async () => {
      for (const delay of delays) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay))
        if (!active) return
        try {
          const result = await localApiJson<ExchangeRates & { baseCurrency: string }>("/api/exchange-rates")
          if (active && result.baseCurrency === "CZK" && Number.isFinite(result.rates?.EUR)) setExchangeRates(result)
          return
        } catch {
          // The local API can start a moment after Vite; the server caches the external rate.
        }
      }
    })()
    return () => { active = false }
  }, [])

  return <ExchangeRatesContext.Provider value={exchangeRates}>{children}</ExchangeRatesContext.Provider>
}

export function useExchangeRates() {
  return useContext(ExchangeRatesContext)
}

import test, { afterEach } from "node:test"
import assert from "node:assert/strict"
import { getExchangeRates, parseCnbRates, resetExchangeRateCache } from "./exchange-rates.mjs"

afterEach(resetExchangeRateCache)

const xml = `<kurzy banka="CNB" datum="12.11.2026" poradi="220">
  <tabulka typ="XML_TYP_CNB_KURZY_DEVIZOVEHO_TRHU">
    <radek kod="EUR" mena="euro" mnozstvi="1" kurz="24,380" zeme="EMU"/>
    <radek kod="HUF" mena="forint" mnozstvi="100" kurz="6,200" zeme="Maďarsko"/>
  </tabulka>
</kurzy>`

test("parses CZK per single currency unit and the CNB publication date", () => {
  assert.deepEqual(parseCnbRates(xml), {
    baseCurrency: "CZK", rates: { CZK: 1, EUR: 24.38, HUF: 0.062 },
    rateDate: "2026-11-12", source: "ČNB",
  })
})

test("caches one CNB request for 24 hours", async () => {
  let requests = 0
  const fetchImpl = async () => { requests++; return new Response(xml) }
  const first = await getExchangeRates({ fetchImpl, now: () => 1000 })
  const second = await getExchangeRates({ fetchImpl, now: () => 1000 + 23 * 60 * 60 * 1000 })

  assert.equal(requests, 1)
  assert.equal(first.rates.EUR, 24.38)
  assert.equal(second.stale, false)
})

test("keeps the last published rate marked stale when CNB is unavailable", async () => {
  const good = await getExchangeRates({ fetchImpl: async () => new Response(xml), now: () => 1000 })
  const stale = await getExchangeRates({ fetchImpl: async () => { throw new Error("offline") }, now: () => 1000 + 25 * 60 * 60 * 1000 })

  assert.equal(stale.rates.EUR, good.rates.EUR)
  assert.equal(stale.stale, true)
})

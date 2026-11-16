import assert from "node:assert/strict"
import test from "node:test"
import { configuredGGDealsApiKey, lookupGGDeals, parseGGDealsPrices } from "./ggdeals.mjs"

const payload = { success: true, data: { "100": { title: "A Game", url: "https://gg.deals/game/a-game/", prices: {
  currency: "EUR", currentRetail: "12.34", currentKeyshops: "8.5", historicalRetail: "4", historicalKeyshops: null,
} } } }

test("GG.deals lookup sends its key only to the provider and parses explicit currency", async () => {
  let requested
  const result = await lookupGGDeals(100, { apiKey: "server-secret", now: () => 1234, fetchImpl: async (url) => {
    requested = new URL(url)
    return Response.json(payload)
  } })
  assert.equal(requested.searchParams.get("key"), "server-secret")
  assert.equal(requested.searchParams.get("ids"), "100")
  assert.equal(requested.searchParams.get("region"), "eu")
  assert.equal(result.checkedAt, 1234)
  assert.deepEqual(result.price, { appid: 100, title: "A Game", url: "https://gg.deals/game/a-game/", currency: "EUR",
    currentRetailCents: 1234, currentKeyshopsCents: 850, historicalRetailCents: 400, historicalKeyshopsCents: null })
  assert.equal(JSON.stringify(result).includes("server-secret"), false)
})

test("GG.deals accepts the configured legacy environment name and prefers the canonical name", () => {
  assert.equal(configuredGGDealsApiKey({ GGDEALS_API: "legacy-secret" }), "legacy-secret")
  assert.equal(configuredGGDealsApiKey({ GGDEALS_API_KEY: "canonical-secret", GGDEALS_API: "legacy-secret" }), "canonical-secret")
  assert.equal(configuredGGDealsApiKey({ GGDEALS_API_KEY: "  ", GGDEALS_API: "legacy-secret" }), "legacy-secret")
})

test("GG.deals missing credentials and provider failures return safe messages", async () => {
  await assert.rejects(lookupGGDeals(100, { apiKey: "" }), error => error.status === 503 && !error.message.includes("key"))
  await assert.rejects(lookupGGDeals(100, { apiKey: "server-secret", fetchImpl: async () => new Response("", { status: 429 }) }),
    error => error.status === 429 && !error.message.includes("server-secret"))
  await assert.rejects(lookupGGDeals(100, { apiKey: "server-secret", fetchImpl: async () => { throw new Error("url?key=server-secret") } }),
    error => error.status === 502 && !error.message.includes("server-secret"))
})

test("GG.deals parser rejects malformed currency and unsafe price strings", () => {
  assert.throws(() => parseGGDealsPrices({ success: true, data: { "100": { prices: { currency: "EUR;", currentRetail: "1" } } } }, 100), /neznámá měna/)
  const parsed = parseGGDealsPrices({ success: true, data: { "100": { prices: { currency: "EUR", currentRetail: "1e6" } } } }, 100)
  assert.equal(parsed.currentRetailCents, null)
})

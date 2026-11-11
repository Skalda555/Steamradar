import assert from "node:assert/strict"
import test from "node:test"
import { decodeMetadata, parseSalePage } from "./steam.mjs"

test("Steam sale parser keeps app, package, and bundle identities separate", () => {
  const html = [
    '<a href="https://store.steampowered.com/app/10/alpha/" class="search_result_row" data-ds-appid="10" data-discount="50" data-price-final="500"><div class="search_capsule"><img src="https://cdn.cloudflare.steamstatic.com/steam/apps/10/capsule.jpg"></div><span class="title">Alpha &amp; Beta</span><div class="discount_final_price">5,00€</div><div class="discount_original_price">10,00€</div><div class="search_released responsive_secondrow">2024</div></a>',
    '<a href="https://store.steampowered.com/sub/20/" class="search_result_row" data-ds-packageid="20" data-discount="25"><span class="title">Two Game Pack</span></a>',
    '<a href="https://store.steampowered.com/bundle/30/" class="search_result_row" data-ds-bundleid="30" data-discount="10"><span class="title">Collection</span></a>',
  ].join("")
  const rows = parseSalePage(html)
  assert.deepEqual(rows.map(({ productKey, productType, appid, packageId }) => ({ productKey, productType, appid, packageId })), [
    { productKey: "app:10", productType: "unknown", appid: 10, packageId: null },
    { productKey: "sub:20", productType: "package", appid: null, packageId: 20 },
    { productKey: "bundle:30", productType: "bundle", appid: null, packageId: 30 },
  ])
  assert.equal(rows[0].name, "Alpha & Beta")
  assert.equal(rows[0].priceFinalCents, 500)
})

test("Steam parser reads discount and current price from nested result elements", () => {
  const html = '<a href="https://store.steampowered.com/app/55/nested/" data-ds-appid="55"><span class="title">Nested Sale</span><div class="discount_pct" data-discount="65">-65%</div><div class="discount_final_price" data-price-final="350">3,50€</div></a>'
  const [game] = parseSalePage(html)
  assert.equal(game.discountPercent, 65)
  assert.equal(game.priceFinalCents, 350)
})

test("Steam Browse metadata identifies DLC and maps weighted tag names", () => {
  const metadata = decodeMetadata([
    { appid: 10, type: 0, tags: [{ tagid: 1, weight: 42 }], reviews: { summary_filtered: { review_count: 500, percent_positive: 90 } } },
    { appid: 11, type: 4, tags: [], reviews: { summary_filtered: { review_count: 10, percent_positive: 70 } } },
  ], [{ tagid: 1, english_name: "Turn-Based Tactics" }])
  assert.equal(metadata.get(10).appType, "game")
  assert.deepEqual(metadata.get(10).genres, ["turn_based_tactics"])
  assert.deepEqual(metadata.get(10).steamTagWeights[0], { id: 1, name: "Turn-Based Tactics", weight: 42, rank: 1 })
  assert.equal(metadata.get(11).appType, "dlc")
  assert.equal(decodeMetadata([{ appid: 12, type: 11, tags: [] }], [{ tagid: 1, english_name: "Strategy" }]).get(12).appType, "music")
})

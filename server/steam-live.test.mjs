import assert from "node:assert/strict"
import test from "node:test"
import { steamWishlistEntry } from "./steam-live.mjs"

test("Steam wishlist prices retain their reported currency for dual-currency display", () => {
  const euro = steamWishlistEntry(1, 1, {
    name: "Euro game", best_purchase_option: { final_price_in_cents: 279, formatted_final_price: "2,79 €" },
  })
  const koruna = steamWishlistEntry(2, 2, {
    name: "Czech game", best_purchase_option: { final_price_in_cents: 27900, formatted_final_price: "279,00 Kč" },
  })
  const unknown = steamWishlistEntry(3, 3, {
    name: "Unknown currency", best_purchase_option: { final_price_in_cents: 279, formatted_final_price: "2.79" },
  })

  assert.equal(euro.currency, "EUR")
  assert.equal(koruna.currency, "CZK")
  assert.equal(unknown.currency, null)
})

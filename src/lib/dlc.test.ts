import { describe, expect, it } from "vitest"
import { excludeDlc, isDlc } from "./dlc"

function example(patch: Partial<{ appid: number; appType: string | null; name: string; tags: string[] }> = {}) {
  return { appid: 100, appType: null, name: "Main Game", tags: [], ...patch }
}
describe("DLC exclusion", () => {
  it("removes Steam-confirmed DLC regardless of title", () => {
    expect(isDlc(example({ appType: "dlc" }))).toBe(true)
    expect(isDlc(example({ appType: "software", name: "FPS Monitor" }))).toBe(true)
    expect(isDlc(example({ appid: 302101, name: "Dying Light - Cuisine & Cargo" }))).toBe(true)
    expect(isDlc(example({ appid: 325723, name: "Dying Light - The Bozak Horde" }))).toBe(true)
    expect(isDlc(example({ appid: 325724, name: "Dying Light: The Following" }))).toBe(true)
    expect(isDlc(example({ appid: 2868390, name: "Brotato: Abyssal Terrors" }))).toBe(true)
  })
  it("filters obvious bundles and passes even with missing app type", () => {
    expect(isDlc(example({ name: "Dying Light - Ultimate Survivor Bundle" }))).toBe(true)
    expect(isDlc(example({ name: "A Game - Season Pass" }))).toBe(true)
    expect(isDlc(example({ name: "Clair Obscur: Expedition 33 – Deluxe Edition Upgrade" }))).toBe(true)
  })
  it("excludes Trainz DLC labels even when metadata has not been enriched", () => {
    const names = [
      "Trainz 2019 DLC - Victorian Railways D1 Class (Type 4 - Newport) Black",
      "Trainz 2019 DLC: Legacy of the Burlington Northern II",
      "Trainz 2019 DLC: Settle and Carlisle",
    ]
    for (const name of names) {
      expect(isDlc(example({name, appType: null})), name).toBe(true)
    }
  })
  it("preserves full games with unknown metadata and avoid generic words", () => {
    expect(isDlc(example({ name: "DLC Quest", appType: "game" }))).toBe(false)
    expect(isDlc(example({ name: "Monster Hunter: World", appType: null }))).toBe(false)
    expect(isDlc(example({ name: "A Game - Definitive Edition" }))).toBe(false)
  })
  it("excludes DLC from the complete base-game catalog", () => {
    const games = [example(), example({ appid: 2, appType: "dlc" }), example({ appid: 302101 })]
    expect(excludeDlc(games).map((g) => g.appid)).toEqual([100])
  })
})

export type GGDealsPrice = {
  appid: number
  title: string
  url: string
  currency: string
  currentRetailCents: number | null
  currentKeyshopsCents: number | null
  historicalRetailCents: number | null
  historicalKeyshopsCents: number | null
}

export type GGDealsLookupResult = {
  appid: number
  region: "eu"
  checkedAt: number
  price: GGDealsPrice | null
  source: "GG.deals"
}

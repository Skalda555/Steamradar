# SteamRadar – pilot externích klíčů (HRK, G2A, Kinguin)

Stav: implementace konektorů a přehledu HOTOVÁ. Oficiální cenové zdroje NENÍ možné živě číst bez partnerského přístupu. Zatím 0 externích cen; nevymýšlet ceny.

## Omezení a bezpečnost
- Přesně 20 Steam App ID uvedených v `src/lib/marketplace-pilot.ts`.
- Údaje a stavy jsou v `marketplacePilotQuotes` a `marketplacePilotStatus`. **Nikdy nepřepisovat `games.priceFinal` ani jiné Steam ceny.**
- Pouze interní `npx convex run marketplace_pilot:runPilot '{}'`. Není veřejný refresh, cron ani hromadné skenování.
- Nejvýše 20 čtení produktů pro G2A a Kinguin za jeden ručně spuštěný běh, 1 HRK feed.
- Neznámá země, Steam account, jiný produkt, DLC, odlišná edice, neplatná nebo starší 24h nabídka = nesmí být prezentována jako platná cena.
- Ceny marketplace jsou **ceny z feedů**, nemusí obsahovat přirážky při platbě. Nikdy neoznačovat jako zaručeně konečné ceny.
- OAuth tajemství a feed URL pouze v bezpečných Convex environment variables. Nikdy do `VITE_*`, zdrojového kódu, git repa ani browseru.
- Následná aktivace cronů vyžaduje výslovné schválení po ověření kvality pilotu.

## Přístupy

**G2A**
- OAuth2 Export API: `G2A_CLIENT_ID`, `G2A_CLIENT_SECRET`.
- Ruční potvrzené párování Steam App ID -> 14místné G2A Product ID: `G2A_PRODUCTS_JSON`, např. `{"1903340":"<skutečné G2A Product ID>"}`.
- Po přístupu OAuth2 POST `https://api.g2a.com/oauth/token`; čtení GET `https://api.g2a.com/export/v1/product-offers/{productId}`.
- Dokumentace: https://www.g2a.com/integration-api/documentation/export-v2/

**Kinguin**
- Starší oficiální eCommerce API: `KINGUIN_API_KEY` (schválený, autentizace X-Api-Key).
- `KINGUIN_PRODUCTS_JSON`: `{"1942280":"<potvrzené Kinguin ID>"}`.
- GET `https://gateway.kinguin.net/esa/api/v1/products/{kinguinId}`. Před aktivací ověřit, zda partner vydává klíč kompatibilní s tímto eCommerce API; nový Merchant API používá OAuth2 a jiný kontrakt.
- Dokumentace: https://github.com/kinguinltdhk/Kinguin-eCommerce-API/blob/master/api/products/v1/README.md
- https://www.kinguin.net/dev-portal/api-access

**HRK Game**
- Produktový feed požádat u HRK: https://www.hrkgame.com/en/account/affiliate_program/
- `HRK_FEED_URL` (HTTPS, max 2 MiB) a `HRK_PRODUCTS_JSON` s mapováním Steam App ID -> HRK product/SKU ID.
- Formát feedu není veřejně garantován. Pilotní adaptér přijímá pouze JSON pole nebo objekt `{"products":[...]}` se schématem u níže. Pokud dodaný feed používá XML/CSV nebo jiné názvy polí, je třeba **jednorázově upravit adaptér podle skutečného schváleného feedu**, ne hádat.

Očekávané HRK JSON pole, zjednodušený kontrakt (ukázková struktura, NE skutečná cena):
```json
{
  "products": [{
    "id": "hrk-actual-sku",
    "name": "DREDGE Steam Key EU",
    "price": "7.99",
    "currency": "EUR",
    "region": "EU",
    "activation": "Steam",
    "edition": "base",
    "delivery": "key",
    "available": true,
    "url": "https://www.hrkgame.com/..."
  }]
}
```
`appid` se připojí serverově podle již ověřeného mapování SKU, není nutné ho ve feedu mít.

## Zprovoznění
1. Získat oficiální přístup (prodejci mohou vyžadovat podnikatelský nebo obchodní účet).
2. Podle schváleného produktového katalogu ručně ověřit App ID, stejnou edici, Steam activation, ČR/EU/Global a způsob dodání. Nevytvářet automatické fuzzy párování.
3. Nastavit hodnoty ve správě bezpečných Convex Environment Variables (nikoliv veřejné klientské env).
4. Jednorázově spustit `npx convex run marketplace_pilot:runPilot '{}'`, zkontrolovat `marketplace_pilot:pilot`.
5. Pro každý zdroj ověřit 2–3 skutečné nabídky včetně regionálního omezení, poplatků a cílové URL. Teprve pak zvážit pravidelné sledování.

## Testy
`npx vitest run src/lib/marketplace-pilot.test.ts convex/marketplace_adapters.test.ts`
` .sandbox/check-errors --strict`

Přístup a mapování nesmí být vyžadovány od návštěvníka. Žádné API klíče nezapisovat do chatu ani do veřejného UI.

# SteamRadar

Český přehled slev na Steamu s lokálním Node.js API a SQLite katalogem. Frontend ukládá profil a uživatelský wishlist do `localStorage`; SQLite obsahuje jeden aktuální katalog se 24hodinovou obnovou. API ceny GG.deals ani ceny z on-demand Steam detailů neukládá.

## Funkce

- Celý stránkovaný katalog zlevněných Steam položek, deduplikace a rozlišení her, DLC a balíčků.
- Vyhledávání, filtry, řazení, statistiky a Match Score nad celým katalogem.
- Herní profil, ruční knihovna, ignorované hry a wishlist v prohlížeči.
- Steam účet, skutečný Steam wishlist a knihovna přes místní API a Steam OpenID.
- Steam detaily a ceny pouze na vyžádání. GG.deals se volá až při uživatelském porovnání; ceny se neukládají.

## Lokální spuštění

1. Nainstalujte Node.js 24 nebo novější a spusťte `npm ci`.
2. Zkopírujte `.env.example` do `.env` a nastavte serverová tajemství.
3. Terminál A: `npm run api`.
4. Terminál B: nastavte `VITE_STEAMRADAR_API_URL=http://127.0.0.1:3001` a spusťte `npm run dev`.
5. Otevřete `http://localhost:3000`.

API ukládá do `data/catalog.sqlite` (nebo do cesty `STEAMRADAR_DB_PATH`). Přesná konfigurace Dockeru, HTTPS OpenID callbacku a GG.deals je v [Fázi 3](docs/local-catalog-phase3.md). Docker Compose připojuje stávající `./data` jako trvalý svazek; před startem nastavte `STEAMRADAR_IMPORT_TOKEN`.

## Proměnné prostředí

- `STEAMRADAR_IMPORT_TOKEN` – chrání ruční importní endpointy.
- `GGDEALS_API_KEY` – serverový klíč; nikdy jej nepředávejte frontend buildu ani `VITE_*` proměnné.
- `STEAMRADAR_PUBLIC_URL`, `STEAMRADAR_PUBLIC_API_URL`, `STEAMRADAR_CORS_ORIGINS` – originy pro UI, API, Steam OpenID a CORS.
- `STEAM_AUTH_SIGNING_SECRET` – alespoň 32 náhodných znaků pro Steam relace.
- `STEAM_WEB_API_KEY` – volitelný klíč pro import Steam knihovny.

## Testy

- Frontend: `npm test -- --run`
- API: `npm run test:api`
- Typy: `npx tsc --noEmit`
- Produkční build: `npm run build`

Historický Convex backend je ponechán v `convex/` jako záloha; aplikace jej nenačítá a produkční závislosti ho neobsahují.

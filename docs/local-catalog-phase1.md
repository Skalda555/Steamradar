# SteamRadar – lokální katalog, fáze 1

Tato fáze přidává samostatné Node.js API a SQLite katalog. Stávající React UI a Convex zůstávají beze změny a API zatím nejsou propojené.

## Spuštění

Node.js 24 nebo novější poskytuje `node:sqlite`; databáze používá WAL a zůstává v `data/catalog.sqlite`.

```powershell
$env:STEAMRADAR_IMPORT_TOKEN = "<dlouhý náhodný token>"
$env:STEAMRADAR_DB_PATH = "./data/catalog.sqlite"
npm run api
```

Lokální import lze spustit ve druhém terminálu:

```powershell
$env:STEAMRADAR_IMPORT_TOKEN = "<stejný token>"
npm run catalog:sample
npm run catalog:import
```

Docker používá stejný server a připojuje `./data` jako trvalý svazek. Před spuštěním Compose vytvoř `.env` z `.env.example` a nastav tajný token. Není nakonfigurovaný žádný plánovač.

## HTTP API

- `GET /api/catalog` – filtrovaný katalog s `page` (1-based) a `limit` (1–100); při prázdné nebo 24 hodin prošlé cache spustí import. Při prázdném katalogu vrací `202` a stav lze sledovat přes status endpoint. Při existující cache vrátí stará data s příznakem `stale`, zatímco obnova běží.
- `GET /api/import/status` – poslední dokončený běh, počty a stav aktuální obnovy.
- `POST /api/import/sample` – jeden Steam výpis, pouze parser/DB smoke check; výsledek se nezveřejní.
- `POST /api/import/full` – stránkuje všechny slevové položky a publikuje katalog až po úspěšném dokončení.
- Importní POST vyžadují hlavičku `x-import-token`. API omezuje požadavky klientů; Steam požadavky jsou sériové, s prodlevou a opakováním chyb 429/5xx.

Filtry `q`, `type`, `minDiscount`, `maxDiscount`, `minPriceCents`, `maxPriceCents`, `minReviewPercent`, `minReviewCount`, `minMetacritic`, `genre`, `excludeGenre`, `platform`, `category`, `yearFrom`, `yearTo`, `isFree`, `onlyNew`, `onlyWatchlist`, `watchlist` a `exclude` se vyhodnotí v SQLite před stránkováním. `sort=match` a `minMatch` přijímají profil jako URL-encoded JSON v parametru `profile`. Katalogové odpovědi podporují gzip a ETag/304.

SQLite obsahuje právě jeden aktivní katalog a dočasnou importní tabulku. Nový katalog se zveřejní v jedné transakci. Při selhání se staging zahodí a starý katalog zůstane dostupný jako zastaralý. Neukládají se ceny GG.deals ani cenové snapshoty.

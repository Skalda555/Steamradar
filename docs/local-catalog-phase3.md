# SteamRadar – Fáze 3: lokální API a GG.deals

Frontend, SQLite katalog i uživatelská data běží bez Convexu a Macaly. Historický backend zůstává pouze v `convex/` jako neaktivní záloha; není součástí klientského ani produkčního runtime.

## Nastavení serveru

- `GGDEALS_API_KEY` – pouze serverové prostředí nebo Docker secret. Nikdy nepoužívat `VITE_` proměnnou.
- `STEAMRADAR_PUBLIC_URL` – veřejná HTTPS adresa UI, kam se po Steam OpenID přihlášení vrací prohlížeč.
- `STEAMRADAR_PUBLIC_API_URL` – veřejná HTTPS adresa lokálního API s cestami `/steam/login` a `/steam/callback`.
- `STEAMRADAR_CORS_ORIGINS` – čárkami oddělené přesné originy UI, nikoli wildcard.
- `STEAM_AUTH_SIGNING_SECRET` – náhodné tajemství alespoň 32 znaků pro šestihodinové Steam relace.
- `STEAM_WEB_API_KEY` – volitelné; povoluje import veřejné Steam knihovny přihlášeného uživatele.
- `STEAMRADAR_DB_PATH` zůstává nastaven na existující `data/catalog.sqlite`; nová databáze ani objem se nevytváří.

Lokálně nastavte při vývoji `VITE_STEAMRADAR_API_URL=http://127.0.0.1:3001`. Při produkčním buildění UI nastavte stejnou proměnnou na interní adresu API nebo zpřístupněte `/api` a `/steam` přes jeden reverzní proxy origin.

## GG.deals

`POST /api/ggdeals/lookup` přijímá Steam App ID. Server přečte klíč z prostředí, zavolá GG.deals pro region EU a vrátí výsledek s `Cache-Control: no-store`. Ceny se nikde neukládají. Frontend volá endpoint pouze po kliknutí na porovnání/obnovení cen. Chyby API se vracejí jako bezpečné české zprávy bez klíče nebo URL s klíčem.

## Steam a uživatelská data

Steam metadata, hledání, vybrané hry, cenu wishlistu i OpenID zajišťuje lokální API. Steam relace se podepisuje serverovým tajemstvím a drží v `sessionStorage`; vlastní radar, profil, ruční knihovna a seznam přání zůstávají v browser `localStorage`. SQLite ukládá pouze katalog her a zachovává stávající 24hodinovou obnovu.

API pro GG.deals ani Steam ceny nezapisuje do SQLite a nemá pro ně cron ani cache. Import katalogu zůstává jediná operace, která zapisuje do stávající SQLite.

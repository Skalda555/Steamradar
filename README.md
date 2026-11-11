# GameRadar

Personalizovaný přehled slev na oficiálním Steam obchodě pro region Česka. Aplikace stahuje reálná
data ze Steamu, ukládá je do databáze Convex a řadí hry podle deterministického skóre shody
s vaším herním profilem. Celé uživatelské rozhraní je v češtině.

## Co aplikace umí

- **Objevovat** – dashboard se statistikami, filtry a kurátorovanými sekcemi (nejlepší shody,
  největší slevy, skryté poklady, nově ve slevě, výhodné nabídky).
- **Nejlepší shody** – žebříček podle skóre shody s vysvětlením výpočtu.
- **Nové slevy** – hry poprvé zachycené za poslední 3 dny.
- **Seznam přání** – vlastní seznam s cílovou cenou a minimální slevou, uložený v prohlížeči.
- **Nastavení** – herní profil, region a měna, stav synchronizace, export/import JSON, reset.
- **Filtry** – sleva, cena, hodnocení a počet recenzí, žánry, vyloučené žánry, vyloučení
  (soulslike, Early Access, VR, DLC…), rok vydání, platformy, minimální shoda, seznam přání,
  nové slevy, řazení a ukládané presety. Filtry se pamatují mezi načteními stránky.

## Datové zdroje

| Zdroj | Co poskytuje | Poznámka |
| --- | --- | --- |
| `store.steampowered.com/search/results/` | appid, název, ceny, sleva, hodnocení, platformy, datum vydání | veřejné hledání obchodu, 1 dotaz na stránku |
| `store.steampowered.com/api/appdetails` | žánry, kategorie, popis, vývojář, typ aplikace | oficiální API, limit ~200 dotazů / 5 min |
| `steamspy.com/api.php` | uživatelské tagy Steamu, poměr pozitivních recenzí | veřejné API, bez klíče |

- Ceny jsou vždy měna, kterou Steam vrátí pro `cc=CZ` (aktuálně EUR). Aplikace ceny nepřepočítává.
- Historické minimum není dostupné, proto se nikde nezobrazuje jako fakt.
- Nepoužíváme SteamDB, key resellery ani obcházení anti-bot ochran.

## Omezení V1

1. **Částečné pokrytí katalogu.** Steam má v ČR běžně 17 000+ zlevněných položek. Katalog se plní
   postupně po 800 hrách na synchronizaci (cyklicky přes stránky hledání). UI zobrazuje až 1 200
   her s nejvyšší slevou a pokrytí přiznává v dashboardu.
2. **Metadata (žánry, tagy) se doplňují postupně.** Kvůli limitu `appdetails` obohatíme 40 her na
   synchronizaci a navíc každou hru při otevření detailu. Hry bez metadat mají nižší spolehlivost
   doporučení, což UI uvádí.
3. **Hodnocení recenzí** pochází z veřejného `appreviews` ekvivalentu přes SteamSpy (Steam endpoint
   `appreviews` je z datacenter blokovaný). Hodnota je proto označena zdrojem a může být mírně
   zpožděná.
4. **Automatická synchronizace** běží přes Convex cron každých 8 hodin (3× denně) a je aktivní po
   nasazení. Volba frekvence v nastavení je uložená preference pro budoucí konfiguraci, neřídí cron
   za běhu.
5. **Seznam přání a nastavení** jsou v `localStorage` prohlížeče (bez přihlášení, jak žádá zadání).
   Nejsou synchronizované mezi zařízeními.
6. **AI obohacení** je připravený přepínač, V1 skóre je plně deterministické a AI nevyžaduje.
7. **Vyloučení podle obtížnosti a časového tlaku** jsou odhady z tagů, ne potvrzená metadata.
   UI to u filtru výslovně uvádí.

## Architektura

```
convex/
  schema.ts   – tabulky games a syncState
  steam.ts    – adaptéry Steamu (parsování, normalizace žánrů, ceny)
  sync.ts     – synchronizace, obohacování, zámek proti překrytí, stav
  crons.ts    – plán 3× denně
  games.ts    – dotazy pro katalog a stav synchronizace
src/
  lib/match.ts       – deterministické skóre shody a česká vysvětlení
  lib/filtering.ts   – filtr a řazení katalogu
  lib/preferences.ts – číselník žánrů, prvků a negativních preferencí
  lib/user-store.tsx – profil, filtry, presety, seznam přání (localStorage)
  routes/            – stránky Objevovat, Nejlepší shody, Nové slevy, Seznam přání, Nastavení
```

Skóre: žánry 30 %, hratelnost 25 %, hodnocení 20 %, osobní preference 15 %, cena 10 %, mínus
penalty za silné negativní preference. Chybějící data se nehodnotí jako negativum, ale jako
neověřený údaj.

## Spuštění a údržba

- Vývoj: `npm run dev`, produkce: `npm run build`.
- Backend Convex: proměnné `VITE_CONVEX_URL`, `CONVEX_DEPLOYMENT`, `CONVEX_DEPLOY_KEY`, `SITE_URL`
  jsou v `.env.local`; nasazení `npx convex deploy`.
- Ruční synchronizace: tlačítko **Aktualizovat** v hlavičce nebo `npx convex run sync:runNow`.
- Pro nezávislý hosting: aplikace je TanStack Start (statický export) + Convex. Convex lze
  provozovat self-hosted; cron a akce jsou běžné Convex funkce bez závislosti na Macaly.
- Žádné placené API klíče nejsou potřeba.

## Ověření

- TypeScript kontrola a CSS kontrola procházejí (`.sandbox/check-errors`).
- Unit testy skóre a filtrů: `npx vitest run src/lib/match.test.ts` (7 testů).
- Synchronizace ověřena reálným během: stovky her ze Steamu, obohacení metadat, uložení do DB.
- V prohlížeči ověřeno: načtení katalogu, filtr žánrů a prázdný stav, detail hry s doplněním
  popisu ze Steamu, přidání do seznamu přání včetně přežití načtení stránky a odebrání,
  nastavení, mobilní zobrazení bez vodorovného posunu a načítání dalších her.

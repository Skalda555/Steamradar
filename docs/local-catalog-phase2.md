# SteamRadar – napojení UI na lokální katalog

## Lokální spuštění

1. Spusť Node API podle `docs/local-catalog-phase1.md` na portu 3001.
2. Pro Vite vývoj nastav `VITE_STEAMRADAR_API_URL=http://127.0.0.1:3001` a spusť `npm run dev`. API povoluje CORS pouze pro `localhost:3000` a `127.0.0.1:3000` ve výchozím nastavení; seznam lze změnit `STEAMRADAR_CORS_ORIGINS`.
3. Při nasazení může reverse proxy zpřístupnit UI a `/api` pod stejným originem. Jinak nastav `VITE_STEAMRADAR_API_URL` na adresu lokálního API a přidej přesný origin UI do `STEAMRADAR_CORS_ORIGINS`.
4. Stávající funkce ponechané na Convexu (GG.deals, načítání detailu a ceny wishlistu) stále vyžadují původní `VITE_CONVEX_URL`.

První hledání načte úplný snapshot `GET /api/catalog?limit=50000&page=1`. Limit pokryje bezpečný horní limit Steam importu, takže UI odešle jeden požadavek místo série volání po stránkách. Odpověď se komprimuje gzip. Stávající UI pak počítá filtry, řazení, Match Score a statistiky z celého snapshotu. Rozhraní API dál podporuje běžné stránkované dotazy.

Při prošlé cache API vrátí poslední kompletní katalog a spustí obnovu na pozadí. UI zobrazuje stáří, zastaralý stav i průběh stran a položek; po úspěšném atomickém zveřejnění načte nový snapshot. Při chybě ponechá původní data.

Žánry, tagy, ceny Steamu, recenze a Match Score pocházejí z lokálního katalogu. Popis hry a dosud nepřestěhované akce (včetně GG.deals) zůstávají na existujícím Convexu. Hry bez žánrů i Steam tagů dostanou „shoda neověřena“; skóre se pro ně nevypočítává.

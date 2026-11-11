# SteamRadar na Synology Container Manager

## Co poběží

Jeden Node.js kontejner obsahuje produkční UI, lokální API i stávající SQLite. Uvnitř kontejneru jsou UI a API na interních portech; Compose zveřejňuje pouze port UI na loopbacku NAS. DSM Reverse Proxy ho zpřístupní přes HTTPS pouze v LAN. SQLite zůstává v `./data/catalog.sqlite` a `./data/catalog.sqlite-wal` na trvalém lokálním svazku. Start kontejneru sám žádné hry nestahuje; prázdný nebo starší katalog se obnoví až při požadavku UI na katalog. Není nastaven cron ani plánovač.

Kontejner neběží jako root. Runtime obraz neinstaluje npm balíčky: použije sestavený SSR výstup a Node built-in SQLite. `GGDEALS_API_KEY` načítá pouze interní API proces ze souborového Docker secretu a na frontend se neposílá.

## Příprava projektové složky

1. Na NAS vytvořte sdílenou složku například `/volume1/docker/steamradar` a do ní zkopírujte zdrojový projekt včetně `Dockerfile`, `compose.yaml`, `package.json`, `package-lock.json`, `server/`, `src/`, `public/`, `vite.config.ts`, `tsconfig.json` a ostatních build konfigurací. Nezahrnujte `node_modules` ani lokální `.output`.
2. V projektové složce vytvořte `data/` a `secrets/`. Tento checkout již obsahuje existující `data/catalog.sqlite` (12 521 katalogových položek, 17,9 MB; poslední úplný scan 10. 11. 2026 v 18:12 UTC, při kontrole ještě v 24h okně). Pro zachování katalogu ji zkopírujte do NAS `data/`; zkopírujte i případné `catalog.sqlite-wal`/`catalog.sqlite-shm`. Zdrojovou DB před kopírováním zastavte/nechte bez otevřeného API. Nic nekopírujte do Docker image a nepřepisujte jiný katalog.
3. Zkopírujte `.env.example` jako `.env`. Nastavte HTTPS LAN adresu, kterou opravdu použijete, například `https://steamradar.lan`, do `STEAMRADAR_PUBLIC_URL`, `STEAMRADAR_PUBLIC_API_URL` a `STEAMRADAR_CORS_ORIGINS`. Originy jsou přesné, bez cesty a bez wildcardu. Port `STEAMRADAR_HTTP_PORT` zůstává 3000.
4. V `secrets/` vytvořte čtyři soubory: `steamradar_import_token` a `steam_auth_signing_secret` musí obsahovat každý alespoň 32 náhodných znaků; `ggdeals_api_key` obsahuje GG.deals API klíč, `steam_web_api_key` je volitelný Steam Web API klíč. Prázdné volitelné soubory jsou povolené, ale musí existovat kvůli Compose. Z SSH terminálu NAS po přechodu do projektové složky vytvořte náhodná tajemství:

   ```sh
   cd /volume1/docker/steamradar
   umask 077
   mkdir -p data secrets
   openssl rand -hex 32 > secrets/steamradar_import_token
   openssl rand -hex 32 > secrets/steam_auth_signing_secret
   : > secrets/ggdeals_api_key
   : > secrets/steam_web_api_key
   ```

   Pokud GG.deals nebo Steam Web API používáte, bezpečně vložte příslušný klíč do odpovídajícího souboru přes správce souborů. Nezadávejte tajemství do `.env`, Compose YAML, Vite proměnných ani příkazové historie.
5. Nastavte vlastnictví `data/` i secret souborů na UID/GID 1000 (uživatel `node` v obrazu), složku `data` nastavte na `750` a soubory v `secrets/` na `400`. Na DSM ACL ověřte také práva sdílené složky. Chyba oprávnění k `/data` zabrání zápisu katalogu.

   ```sh
   sudo chown -R 1000:1000 data secrets
   sudo chmod 750 data
   sudo chmod 400 secrets/*
   ```

## Lokální HTTPS bez zveřejnění na internetu

1. V lokální DNS nastavte `steamradar.lan` na LAN adresu NAS a zajistěte důvěryhodný certifikát pro tento název na DSM. Jinou zvolenou LAN adresu zapište shodně do `.env`.
2. V **Ovládací panel → Přihlašovací portál → Upřesnit → Reverzní proxy** vytvořte pravidlo HTTPS pro `steamradar.lan`, cílový protokol HTTP, host `127.0.0.1`, port `3000`.
3. Port 3000 zůstává v Compose navázán pouze na `127.0.0.1` NAS. Nezapínejte přesměrování portu na routeru, QuickConnect tunel ani veřejný reverzní proxy přístup. DSM firewall omezte na LAN.

HTTPS a přesný host jsou nutné pro bezpečné Steam OpenID přihlášení. Bez nastavení LAN HTTPS zůstanou běžné stránky dostupné lokálně, ale Steam login nebude nakonfigurován.

## Spuštění v Container Manageru

1. Otevřete **Container Manager → Projekt → Vytvořit**.
2. Zadejte název `steamradar`, zvolte složku `/volume1/docker/steamradar` a použijte v ní existující `compose.yaml`.
3. Zkontrolujte cestu `./data:/data`, loopback mapování portu a čtyři secret soubory. Nevyplňujte žádný klíč do formuláře prostředí kontejneru.
4. Spusťte projekt a v **Kontejner → steamradar → Protokol** ověřte událost `steamradar_listening` a zdravý stav.

Container Manager musí při vytvoření projektu sestavit Dockerfile. NAS proto potřebuje odchozí přístup k Docker Hubu a npm registru pouze během prvního buildu; běžné použití kontaktuje Steam při katalogové obnově a GG.deals jen na výslovnou akci uživatele. Tento postup sám neotevírá příchozí internetový přístup.

## První naplnění a ověření trvalosti

- Při kopii výše uvedené databáze je katalog naplněný už při prvním spuštění. Otevření UI do 24 hodin scan nespustí. Pokud nasazujete prázdnou databázi, první uživatelský požadavek na `/api/catalog` spustí úplný import na pozadí; stav sledujte v UI.
- Ruční předběžný import nebo obnova: v terminálu kontejneru spusťte `node /app/server/import-cli.mjs full` a nechte jej doběhnout do stavu `complete`. Importní CLI načte token ze secret souboru; nevkládejte jej do příkazu. Neopakujte import, dokud předchozí běží.
- Zkontrolujte `https://steamradar.lan/api/import/status`: musí uvádět `state: complete`, počet položek a `stale: false`.
- V Container Manageru kontejner zastavte a znovu spusťte. Zopakujte kontrolu. `lastSuccessAt` a počet her musí zůstat zachované; pokud katalog stále není starší než 24 hodin, restart nesmí spustit sken.
- Po expiraci se refresh spustí až při dalším požadavku `/api/catalog`. Selhání importu ponechá poslední úplný katalog označený jako zastaralý.

## Omezení ověření v této změně

V pracovním prostředí není dostupný Docker CLI ani přístup k Synology NAS. Proto nebyl sestaven ani spuštěn kontejner, nebyl proveden první Steam import v kontejneru a nebyl ověřen restart s NAS bind mountem. Dostupnost GG.deals z konkrétního NAS, DNS/firewall, oprávnění jeho sdílené složky, DSM proxy/certifikát a chování konkrétní verze Container Manageru ověřte až po nasazení v LAN. Lokální API testy ověřují persistenci při opětovném otevření stejného SQLite souboru; nenahrazují restart kontejneru.

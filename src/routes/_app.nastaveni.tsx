import { createFileRoute } from "@tanstack/react-router"
import { useRef, useState } from "react"
import { Download, RotateCcw, Upload } from "lucide-react"
import {
  GAMEPLAY_PREFERENCES,
  GENRE_PREFERENCES,
  MODERATE_NEGATIVES,
  STRONG_NEGATIVES,
  type PreferenceOption,
} from "../lib/preferences"
import { formatDateTime, formatNumber } from "../lib/format"
import { useUserData } from "../lib/user-store"
import { useCatalog } from "../lib/use-catalog"
import { cn } from "../lib/utils"
import siteMetadata from "../metadata.json"

const page = siteMetadata["/nastaveni"]

export const Route = createFileRoute("/_app/nastaveni")({
  head: () => ({
    meta: [
      { title: page.title },
      { name: "description", content: page.description },
      { property: "og:title", content: page.title },
      { property: "og:description", content: page.description },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SettingsPage,
})

function PreferenceChips({
  options,
  selected,
  onToggle,
}: {
  options: PreferenceOption[]
  selected: string[]
  onToggle: (key: string) => void
}) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const active = selected.includes(option.key)
        return (
          <button
            key={option.key}
            type="button"
            onClick={() => onToggle(option.key)}
            aria-pressed={active}
            className={cn(
              "rounded border px-2 py-1 text-[11px] transition-colors",
              active
                ? "border-primary/60 bg-primary/15 text-primary"
                : "border-border bg-secondary/50 text-muted-foreground hover:text-foreground",
            )}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

function SettingsPage() {
  const { state, setProfile, updateSettings, importState, resetAll } = useUserData()
  const { status, gamesLoading } = useCatalog()
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const toggle = (key: "strongGenres" | "moderateGenres" | "gameplayElements" | "strongNegatives" | "moderateNegatives", value: string) => {
    setProfile((profile) => {
      const list = profile[key]
      return {
        ...profile,
        [key]: list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value],
      }
    })
  }

  const exportSettings = () => {
    const payload = {
      app: "SteamRadar",
      version: 1,
      exportedAt: new Date().toISOString(),
      profile: state.profile,
      filters: state.filters,
      presets: state.presets,
      watchlist: state.watchlist,
      ownedGames: state.ownedGames,
      dislikedAppids: state.dislikedAppids,
      radar: state.radar,
      settings: state.settings,
    }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" })
    const url = URL.createObjectURL(blob)
    const link = document.createElement("a")
    link.href = url
    link.download = "steamradar-nastaveni.json"
    link.click()
    URL.revokeObjectURL(url)
    setMessage({ tone: "ok", text: "Nastavení bylo exportováno do souboru JSON." })
  }

  const handleImport = async (file: File) => {
    try {
      const text = await file.text()
      const parsed = JSON.parse(text)
      const result = importState(parsed)
      setMessage({ tone: result.ok ? "ok" : "error", text: result.message })
    } catch {
      setMessage({
        tone: "error",
        text: "Soubor není platný JSON. Původní nastavení zůstalo beze změny.",
      })
    }
  }

  const syncState = status?.state

  return (
    <div className="space-y-5">
      <header className="radar-grid rounded-xl border border-border/80 p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">
          Nastavení
        </p>
        <h1 className="mt-1 font-display text-2xl font-bold">Herní profil a Live Search</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Všechna nastavení se ukládají do tohoto prohlížeče. Žádný účet není potřeba. Doporučení
          se přepočítají okamžitě po změně preferencí.
        </p>
      </header>

      {message ? (
        <p
          data-testid="settings-message"
          className={cn(
            "rounded border px-3 py-2 text-xs",
            message.tone === "ok"
              ? "border-positive/40 bg-positive/10 text-positive"
              : "border-destructive/40 bg-destructive/10 text-destructive",
          )}
        >
          {message.text}
        </p>
      ) : null}

      <section className="space-y-4 rounded-lg border border-border/80 bg-panel p-4">
        <h2 className="font-display text-sm font-semibold">Silně preferované žánry</h2>
        <PreferenceChips
          options={GENRE_PREFERENCES}
          selected={state.profile.strongGenres}
          onToggle={(key) => toggle("strongGenres", key)}
        />

        <h2 className="font-display text-sm font-semibold">Středně preferované žánry</h2>
        <PreferenceChips
          options={GENRE_PREFERENCES.filter(
            (option) => !state.profile.strongGenres.includes(option.key),
          )}
          selected={state.profile.moderateGenres}
          onToggle={(key) => toggle("moderateGenres", key)}
        />

        <h2 className="font-display text-sm font-semibold">Preferované herní prvky</h2>
        <PreferenceChips
          options={GAMEPLAY_PREFERENCES}
          selected={state.profile.gameplayElements}
          onToggle={(key) => toggle("gameplayElements", key)}
        />

        <h2 className="font-display text-sm font-semibold">Silné negativní preference</h2>
        <p className="text-[11px] text-muted-foreground">Osobní radar skryje hry s odpovídajícími tagy nebo žánry; v ostatních přehledech tyto preference snižují shodu.</p>
        <PreferenceChips
          options={STRONG_NEGATIVES}
          selected={state.profile.strongNegatives}
          onToggle={(key) => toggle("strongNegatives", key)}
        />

        <h2 className="font-display text-sm font-semibold">Mírné negativní preference</h2>
        <PreferenceChips
          options={MODERATE_NEGATIVES}
          selected={state.profile.moderateNegatives}
          onToggle={(key) => toggle("moderateNegatives", key)}
        />

        <div>
          <h2 className="font-display text-sm font-semibold">Referenční hry</h2>
          <p className="mt-1 text-[11px] text-muted-foreground">
            Referenční hry popisují preferovaný styl hraní. Nejde o potvrzení vlastnictví a v V1
            nevstupují do výpočtu skóre.
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {state.profile.referenceGames.map((game) => (
              <span
                key={game}
                className="rounded border border-border bg-secondary/50 px-2 py-1 text-[11px] text-muted-foreground"
              >
                {game}
              </span>
            ))}
          </div>
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3 rounded-lg border border-border/80 bg-panel p-4">
          <h2 className="font-display text-sm font-semibold">Steam region a měna</h2>
          <label className="block text-[11px] text-muted-foreground">
            Region Steamu
            <select
              value={state.settings.region}
              onChange={(event) => updateSettings({ region: event.target.value })}
              className="mt-0.5 block h-8 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
            >
              <option value="CZ">Česká republika (cc=CZ)</option>
            </select>
          </label>
          <label className="block text-[11px] text-muted-foreground">
            Preferovaná měna
            <select
              value={state.settings.preferredCurrency}
              onChange={(event) => updateSettings({ preferredCurrency: event.target.value })}
              className="mt-0.5 block h-8 w-full rounded border border-border bg-background px-2 text-xs text-foreground"
            >
              <option value="EUR">EUR (měna vrácená Steamem)</option>
              <option value="CZK">CZK (bez přepočtu)</option>
            </select>
          </label>
          <p className="text-[11px] text-muted-foreground">
            SteamRadar ceny nepřepočítává. Zobrazuje vždy měnu, kterou Steam pro region ČR skutečně
            vrátí.
          </p>
        </div>

        <div className="space-y-2 rounded-lg border border-border/80 bg-panel p-4">
          <h2 className="font-display text-sm font-semibold">Lokální SQLite katalog</h2>
          <p className="text-xs text-muted-foreground">
            Automatické plánované skeny jsou vypnuté. Při prvním hledání se katalog načte
            ze Steamu; platná cache se znovu použije 24 hodin. V databázi je
            {" "}{formatNumber(status?.storedGames ?? 0)} zlevněných her.
            Profil, filtry a vlastní seznam přání se ukládají pouze lokálně ve vašem prohlížeči.
          </p>
          {gamesLoading ? (
            <p className="text-[11px] text-muted-foreground">Načítám stav katalogu…</p>
          ) : null}
        </div>
      </section>

      <section className="space-y-3 rounded-lg border border-border/80 bg-panel p-4">
        <h2 className="font-display text-sm font-semibold">AI obohacení doporučení</h2>
        <label className="flex items-start gap-2 text-xs">
          <input
            type="checkbox"
            checked={state.settings.aiEnrichment}
            onChange={(event) => updateSettings({ aiEnrichment: event.target.checked })}
            className="mt-0.5 size-4 accent-[hsl(var(--primary))]"
          />
          <span>
            Zapnout experimentální AI obohacení
            <span className="mt-0.5 block text-[11px] text-muted-foreground">
              V1 skóre je plně deterministické a AI nepotřebuje. Přepínač jen ukládá volbu pro
              budoucí modul, na výpočet shody nemá vliv.
            </span>
          </span>
        </label>
      </section>

      <section className="space-y-3 rounded-lg border border-border/80 bg-panel p-4">
        <h2 className="font-display text-sm font-semibold">Export a import dat</h2>
        <p className="text-[11px] text-muted-foreground">
          Export obsahuje herní profil, filtry, uložené presety a seznam přání. Import se nejdřív
          ověří, při chybě zůstanou původní data nedotčená.
        </p>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={exportSettings}
            data-testid="export-settings"
            className="inline-flex h-9 items-center gap-2 rounded border border-primary/40 bg-primary/10 px-3 text-xs font-medium text-primary hover:bg-primary/20"
          >
            <Download className="size-4" /> Exportovat nastavení
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="inline-flex h-9 items-center gap-2 rounded border border-border bg-secondary/60 px-3 text-xs font-medium hover:bg-secondary"
          >
            <Upload className="size-4" /> Importovat nastavení
          </button>
          <input
            ref={fileRef}
            type="file"
            accept="application/json"
            className="hidden"
            data-testid="import-input"
            onChange={(event) => {
              const file = event.target.files?.[0]
              if (file) void handleImport(file)
              event.target.value = ""
            }}
          />
        </div>
      </section>

      <section className="space-y-2 rounded-lg border border-destructive/40 bg-destructive/5 p-4">
        <h2 className="font-display text-sm font-semibold text-destructive">Obnovit výchozí stav</h2>
        <p className="text-[11px] text-muted-foreground">
          Smaže herní profil, filtry, presety i seznam přání v tomto prohlížeči. Katalog her zůstane
          zachován.
        </p>
        {confirmReset ? (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                resetAll()
                setConfirmReset(false)
                setMessage({ tone: "ok", text: "Nastavení bylo obnoveno do výchozího stavu." })
              }}
              className="inline-flex h-8 items-center gap-1 rounded bg-destructive px-3 text-xs font-semibold text-destructive-foreground"
            >
              Ano, obnovit výchozí
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="inline-flex h-8 items-center rounded border border-border px-3 text-xs"
            >
              Zrušit
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className="inline-flex h-8 items-center gap-1 rounded border border-destructive/50 px-3 text-xs font-medium text-destructive"
          >
            <RotateCcw className="size-3.5" /> Obnovit výchozí nastavení
          </button>
        )}
      </section>
    </div>
  )
}

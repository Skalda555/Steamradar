import { Bookmark, RotateCcw, Save, Trash2 } from "lucide-react"
import { useEffect, useState } from "react"
import {useCatalog} from "../lib/use-catalog"
import {
  EXCLUSION_OPTIONS,
  GENRE_OPTIONS,
  SORT_OPTIONS,
  genreLabel,
} from "../lib/preferences"
import { activeFilterCount } from "../lib/filtering"
import { useUserData } from "../lib/user-store"
import type { Filters, SortKey } from "../lib/types"
import { cn } from "../lib/utils"

const CURRENT_YEAR = new Date().getFullYear()

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </span>
      {children}
    </label>
  )
}

function Chip({
  active,
  children,
  onClick,
  testId,
}: {
  active: boolean
  children: React.ReactNode
  onClick: () => void
  testId?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      aria-pressed={active}
      className={cn(
        "rounded border px-1.5 py-0.5 text-[11px] transition-colors",
        active
          ? "border-primary/60 bg-primary/15 text-primary"
          : "border-border bg-secondary/50 text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  )
}

function Section({ title, children, open }: { title: string; children: React.ReactNode; open?: boolean }) {
  return (
    <details open={open} className="group border-b border-border/60 pb-3 last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center justify-between py-2 text-xs font-semibold uppercase tracking-wide text-foreground/80">
        {title}
        <span className="text-muted-foreground transition-transform group-open:rotate-45">+</span>
      </summary>
      <div className="space-y-2.5 pt-1">{children}</div>
    </details>
  )
}

export function FilterPanel({ compact = false, onReset }: { compact?: boolean; onReset?: () => void }) {
  const { state, setFilters, resetFilters, savePreset, applyPreset, deletePreset } = useUserData()
  const filters = state.filters
  const {status:catalogStatus}=useCatalog()
  const metacriticUnavailable = catalogStatus?.metacriticGames === 0
  const [presetName, setPresetName] = useState("")

  const update = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }))

  useEffect(() => {
    if (metacriticUnavailable && filters.minMetacritic > 0) {
      setFilters(current => current.minMetacritic > 0 ? { ...current, minMetacritic: 0 } : current)
    }
  }, [filters.minMetacritic, metacriticUnavailable, setFilters])
  const toggleArray = (key: "genres" | "excludedGenres" | "exclusions" | "platforms", value: string) => {
    setFilters((current) => {
      const list = current[key]
      return {
        ...current,
        [key]: list.includes(value) ? list.filter((entry) => entry !== value) : [...list, value],
      }
    })
  }

  const count = activeFilterCount(filters)

  return (
    <div
      data-testid="filter-panel"
      className={cn(
        "rounded-lg border border-border/80 bg-panel p-3",
        compact ? "" : "lg:self-start",
      )}
    >
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-display text-sm font-semibold">Filtry</h2>
        <div className="flex items-center gap-2">
          {count > 0 ? (
            <span className="numeric rounded bg-primary/15 px-1.5 text-[11px] text-primary">
              {count}
            </span>
          ) : null}
          <button
            type="button"
            onClick={() => { resetFilters(); onReset?.() }}
            data-testid="reset-filters"
            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3" /> Reset
          </button>
        </div>
      </div>

      <Section title="Sleva a hodnocení" open>
        <Field label={`Minimální sleva: ${filters.minDiscount} %`}>
          <input
            type="range"
            min={0}
            max={90}
            step={5}
            value={filters.minDiscount}
            onChange={(event) => update({ minDiscount: Number(event.target.value) })}
            aria-label="Minimální sleva"
            className="h-1.5 w-full accent-[hsl(var(--primary))]"
          />
        </Field>
        <Field label={`Minimální hodnocení na Steamu: ${filters.minReviewPercent} %`}>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={filters.minReviewPercent}
            onChange={(event) => update({ minReviewPercent: Number(event.target.value) })}
            aria-label="Minimální hodnocení na Steamu"
            data-testid="steam-rating-slider"
            className="h-1.5 w-full accent-[hsl(var(--primary))]"
          />
        </Field>
        <Field label={`Minimální Metacritic: ${metacriticUnavailable ? "nedostupný" : filters.minMetacritic || "vypnuto"}`}>
          <input
            type="range"
            min={0}
            max={100}
            step={5}
            value={filters.minMetacritic ?? 0}
            disabled={metacriticUnavailable}
            onChange={(event) => update({ minMetacritic: Number(event.target.value) })}
            aria-label="Minimální Metacritic"
            data-testid="metacritic-slider"
            className="h-1.5 w-full accent-[hsl(var(--primary))]"
          />
          <span className="block text-[10px] text-muted-foreground">
            {metacriticUnavailable
              ? "Metacritic skóre nyní nejsou dostupná. Filtr je vypnutý a neovlivňuje výsledky."
              : "Při zapnutí se zobrazí pouze hry s dostupným skóre kritiků. Neověřené hry se neberou jako špatně hodnocené – zatím nemají data."}
          </span>
          <span data-testid="metacritic-coverage" className="block text-[10px] text-primary">
            Metacritic dostupný u {catalogStatus?.metacriticGames ?? "…"} z {catalogStatus?.eligibleGames ?? "…"} zlevněných položek katalogu (bez známých DLC a softwaru).
          </span>
        </Field>
        <Field label="Minimální počet Steam recenzí">
          <input
            type="number"
            min={0}
            step={100}
            value={filters.minReviewCount}
            onChange={(event) => update({ minReviewCount: Math.max(0, Number(event.target.value) || 0) })}
            data-testid="min-review-count"
            aria-label="Minimální počet Steam recenzí"
            className="h-8 w-full rounded border border-border bg-background px-2 text-xs"
          />
          <span className="block text-[10px] text-muted-foreground">0 = bez omezení počtu recenzí.</span>
        </Field>
        <Field label="Seřadit podle">
          <select
            value={filters.sort}
            onChange={(event) => update({ sort: event.target.value as SortKey })}
            data-testid="sort-select"
            className="h-8 w-full rounded border border-border bg-background px-1.5 text-xs"
          >
            {SORT_OPTIONS.map((option) => (
              <option key={option.key} value={option.key}>
                {option.label}
              </option>
            ))}
          </select>
        </Field>
      </Section>

      <Section title="Žánry" open>
        <div className="flex flex-wrap gap-1">
          {GENRE_OPTIONS.map((option) => (
            <Chip
              key={option.key}
              testId={`genre-${option.key}`}
              active={filters.genres.includes(option.key)}
              onClick={() => toggleArray("genres", option.key)}
            >
              {option.label}
            </Chip>
          ))}
        </div>
      </Section>

      <p className="text-[11px] text-muted-foreground">Při výběru více žánrů stačí shoda s jedním. Hra může patřit do několika žánrů.</p>

      <Section title="Vyloučené žánry">
        <div className="flex flex-wrap gap-1">
          {GENRE_OPTIONS.map((option) => (
            <Chip
              key={option.key}
              active={filters.excludedGenres.includes(option.key)}
              onClick={() => toggleArray("excludedGenres", option.key)}
            >
              {option.label}
            </Chip>
          ))}
        </div>
      </Section>

      <p className="text-[11px] text-muted-foreground">DLC jsou automaticky vyřazena z nabídky her.</p>

      <Section title="Vyloučit">
        <div className="space-y-1">
          {EXCLUSION_OPTIONS.map((option) => (
            <label key={option.key} className="flex items-start gap-2 text-xs">
              <input
                type="checkbox"
                checked={filters.exclusions.includes(option.key)}
                onChange={() => toggleArray("exclusions", option.key)}
                className="mt-0.5 size-3.5 accent-[hsl(var(--primary))]"
              />
              <span>
                {option.label}
                {option.hint ? (
                  <span className="block text-[10px] text-muted-foreground/80">{option.hint}</span>
                ) : null}
              </span>
            </label>
          ))}
        </div>
        <p className="text-[11px] text-muted-foreground">
          Některé vlastnosti (obtížnost, časový tlak) Steam neuvádí spolehlivě. Filtr je proto
          odhadem z tagů, ne potvrzeným údajem.
        </p>
      </Section>

      <Section title="Vydání a platformy">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Rok od">
            <input
              type="number"
              min={1990}
              max={CURRENT_YEAR + 2}
              value={filters.releaseYearFrom ?? ""}
              onChange={(event) =>
                update({
                  releaseYearFrom: event.target.value === "" ? null : Number(event.target.value),
                })
              }
              placeholder="1990"
              className="h-8 w-full rounded border border-border bg-background px-2 text-xs"
            />
          </Field>
          <Field label="Rok do">
            <input
              type="number"
              min={1990}
              max={CURRENT_YEAR + 2}
              value={filters.releaseYearTo ?? ""}
              onChange={(event) =>
                update({
                  releaseYearTo: event.target.value === "" ? null : Number(event.target.value),
                })
              }
              placeholder={String(CURRENT_YEAR)}
              className="h-8 w-full rounded border border-border bg-background px-2 text-xs"
            />
          </Field>
        </div>
        <div className="flex flex-wrap gap-1">
          {[
            { key: "win", label: "Windows" },
            { key: "mac", label: "macOS" },
            { key: "linux", label: "Linux" },
          ].map((option) => (
            <Chip
              key={option.key}
              active={filters.platforms.includes(option.key)}
              onClick={() => toggleArray("platforms", option.key)}
            >
              {option.label}
            </Chip>
          ))}
        </div>
      </Section>

      <Section title="Shoda a seznam přání">
        <Field label={`Minimální shoda: ${filters.minMatch}/100`}>
          <input
            type="range"
            min={0}
            max={95}
            step={5}
            value={filters.minMatch}
            onChange={(event) => update({ minMatch: Number(event.target.value) })}
            aria-label="Minimální shoda"
            className="h-1.5 w-full accent-[hsl(var(--primary))]"
          />
        </Field>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={filters.onlyWatchlist}
            onChange={(event) => update({ onlyWatchlist: event.target.checked })}
            className="size-3.5 accent-[hsl(var(--primary))]"
          />
          Jen hry v seznamu přání
        </label>
        <label className="flex items-center gap-2 text-xs">
          <input
            type="checkbox"
            checked={filters.onlyNew}
            onChange={(event) => update({ onlyNew: event.target.checked })}
            className="size-3.5 accent-[hsl(var(--primary))]"
          />
          Jen nově nalezené slevy
        </label>
      </Section>

      <Section title="Uložené filtry">
        <div className="flex gap-1">
          <input
            value={presetName}
            onChange={(event) => setPresetName(event.target.value)}
            placeholder="Název presetu"
            aria-label="Název presetu"
            className="h-8 min-w-0 flex-1 rounded border border-border bg-background px-2 text-xs"
          />
          <button
            type="button"
            onClick={() => {
              savePreset(presetName)
              setPresetName("")
            }}
            className="inline-flex h-8 items-center gap-1 rounded border border-primary/40 bg-primary/10 px-2 text-[11px] text-primary hover:bg-primary/20"
          >
            <Save className="size-3" /> Uložit
          </button>
        </div>
        {state.presets.length === 0 ? (
          <p className="text-[11px] text-muted-foreground">Zatím žádné uložené filtry.</p>
        ) : (
          <ul className="space-y-1">
            {state.presets.map((preset) => (
              <li key={preset.id} className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => applyPreset(preset.id)}
                  className="inline-flex min-w-0 flex-1 items-center gap-1 rounded border border-border bg-secondary/50 px-1.5 py-1 text-[11px] hover:text-primary"
                >
                  <Bookmark className="size-3 shrink-0" />
                  <span className="truncate">{preset.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => deletePreset(preset.id)}
                  aria-label={`Smazat preset ${preset.name}`}
                  className="inline-flex size-6 items-center justify-center rounded border border-border text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="size-3" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {filters.genres.length > 0 ? (
        <p className="mt-2 text-[11px] text-muted-foreground">
          Vybrané žánry: {filters.genres.map(genreLabel).join(", ")}
        </p>
      ) : null}
    </div>
  )
}

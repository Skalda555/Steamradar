import { createFileRoute } from "@tanstack/react-router"
import { useCallback, useEffect, useMemo, useState } from "react"
import { ExternalLink, Heart, Loader2, LogIn, LogOut, RefreshCw, ShieldCheck } from "lucide-react"
import {useCatalog} from "../lib/use-catalog"
import { formatPrice } from "../lib/format"
import { filterSteamWishlist, sortSteamWishlist, STEAM_WISHLIST_SORT_OPTIONS, type SteamWishlistSort } from "../lib/steam-wishlist-sort"
import {getSteamToken,clearSteamToken,steamSiteUrl,steamLoginUrl} from "../lib/steam-session"

type SteamItem = {
  appid: number
  priority: number | null
  name: string | null
  image: string | null
  price: string | null
  priceCents?: number | null
  discountPercent: number | null
  steamUrl: string
}
type SteamWishlist = {
  steamId: string
  total: number
  limited: boolean
  items: SteamItem[]
  checkedAt: number
  region: string
}
type AccountResponse = { steamId: string | null }

export const Route = createFileRoute("/_app/steam-wishlist")({
  component: SteamWishlistPage,
  head: () => ({ meta: [{ title: "Steam wishlist | SteamRadar" }] }),
})

const STEAM_SITE_URL: string = steamSiteUrl((import.meta as any).env)

async function getJson<T>(path: string): Promise<T> {
  const token = getSteamToken()
  if (!token) throw new Error("Steam účet není připojen.")
  const response = await fetch(STEAM_SITE_URL + path, {
    cache: "no-store", headers: { Authorization: "Bearer " + token },
  })
  const result = await response.json() as T & { error?: string }
  if (!response.ok) throw new Error(result.error || "Požadavek se nepodařil")
  return result
}

function SteamWishlistPage() {
  const [steamId, setSteamId] = useState<string | null>(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [wishlist, setWishlist] = useState<SteamWishlist | null>(null)
  const [sort, setSort] = useState<SteamWishlistSort>("discount_desc")
  const [search, setSearch] = useState("")
  const [onlyDiscounted, setOnlyDiscounted] = useState(false)
  const {games:catalog}=useCatalog({includeLowReview:true})
  const catalogById = useMemo(() => new Map((catalog ?? []).map(g => [g.appid, g])), [catalog])
  const findName = useCallback((appid: number) => catalogById.get(appid)?.name ?? null, [catalogById])
  const visibleItems = useMemo(() => {
    const available = filterSteamWishlist(wishlist?.items ?? [], search, onlyDiscounted, findName)
    return sortSteamWishlist(available, sort, findName)
  }, [wishlist, search, onlyDiscounted, sort, findName])

  const reload = useCallback(async () => {
    setLoading(true)
    setError(null)
    try { setWishlist(await getJson<SteamWishlist>("/steam/wishlist")) }
    catch (err) { setWishlist(null); setError(err instanceof Error ? err.message : "Steam není dostupný.") }
    finally { setLoading(false) }
  }, [])

  useEffect(() => {
    let active = true
    const token = getSteamToken()
    if (!token) {
      setAuthLoading(false)
      return () => { active = false }
    }
    void getJson<AccountResponse>("/steam/me")
      .then(data => { if (active) setSteamId(data.steamId) })
      .catch(() => {
        if (active) {
          clearSteamToken()
          setError("Relace Steam vypršela. Přihlaste se znovu.")
        }
      })
      .finally(() => { if (active) setAuthLoading(false) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if (steamId) void reload()
  }, [steamId, reload])

  function logout() {
    clearSteamToken()
    setSteamId(null)
    setWishlist(null)
    setError(null)
  }

  const loginError = typeof window !== "undefined"
    && new URLSearchParams(window.location.search).get("steamLogin") === "failed"

  return (
    <div className="space-y-5">
      <header className="radar-grid rounded-xl border border-border/80 p-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-primary">Steam účet</p>
        <h1 className="mt-1 font-display text-2xl font-bold">Můj Steam wishlist</h1>
        <p className="mt-2 max-w-3xl text-sm text-muted-foreground">
          Hry z tvého skutečného Steam seznamu přání. Bez omezení na minimální počet recenzí.
          Ceny z českého Steamu jsou orientační a dostupnost závisí na nastavení soukromí.
          SteamRadar nemění žádné položky na Steamu.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {authLoading ? <span className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin"/> Ověřuji přihlášení…</span>
            : steamId ? (
              <>
                <span className="inline-flex items-center gap-2 rounded-md border border-positive/40 px-3 py-2 text-xs text-positive">
                  <ShieldCheck className="size-4" /> Steam účet {steamId}
                </span>
                <button type="button" onClick={() => void reload()} disabled={loading}
                  className="inline-flex items-center gap-2 rounded-md border border-border bg-secondary px-3 py-2 text-xs hover:border-primary/50 disabled:opacity-50">
                  <RefreshCw className="size-4" /> Obnovit wishlist
                </button>
                <button type="button" onClick={logout}
                  className="inline-flex items-center gap-2 rounded-md border border-border bg-secondary px-3 py-2 text-xs hover:border-primary/50">
                  <LogOut className="size-4" /> Odpojit Steam
                </button>
              </>
            ) : (
              <a href={steamLoginUrl(STEAM_SITE_URL,"wishlist",typeof window!=="undefined"?window.location.hostname:"")} data-testid="steam-login"
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:opacity-90">
                <LogIn className="size-4" /> Přihlásit přes Steam
              </a>
            )}
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Steam OpenID ověří tvůj účet. SteamRadar nikdy nevyžaduje tvoje Steam heslo.
          Pro import musí mít Steam profil a herní podrobnosti veřejnou viditelnost.
        </p>
      </header>

      {loginError ? (
        <p role="alert" className="rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm">
          Přihlášení nebylo potvrzeno. Zkus ho zopakovat.
        </p>
      ) : null}
      {error ? (
        <div role="alert" className="space-y-2 rounded-md border border-warning/40 bg-panel p-4 text-sm">
          <p>{error}</p>
          {steamId ? <a className="text-primary underline" href="https://steamcommunity.com/my/edit/settings" target="_blank" rel="noopener noreferrer">Nastavení soukromí na Steamu</a> : null}
        </div>
      ) : null}

      {steamId && loading ? (
        <div data-testid="steam-wishlist-loading" className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Načítám wishlist přímo ze Steamu…
        </div>
      ) : null}
      {steamId && wishlist && !loading ? (
        <section data-testid="steam-wishlist" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p><strong>{wishlist.total}</strong> položek na Steam wishlistu</p>
            <span className="text-xs text-muted-foreground">Zdroj: Steam · region ČR</span>
          </div>
          <div className="flex flex-wrap items-end gap-3 rounded-lg border border-border/80 bg-panel p-3" data-testid="steam-wishlist-controls">
            <label className="min-w-[170px] flex-1 space-y-1 text-xs text-muted-foreground">
              <span>Hledat ve wishlistu</span>
              <input type="search" value={search} onChange={event => setSearch(event.target.value)}
                placeholder="Název hry…" aria-label="Hledat ve Steam wishlistu"
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground"/>
            </label>
            <label className="min-w-[190px] space-y-1 text-xs text-muted-foreground">
              <span>Seřadit podle</span>
              <select value={sort} onChange={event => setSort(event.target.value as SteamWishlistSort)}
                aria-label="Seřadit Steam wishlist" data-testid="steam-wishlist-sort"
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground">
                {STEAM_WISHLIST_SORT_OPTIONS.map(option =>
                  <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            <label className="flex h-9 items-center gap-2 text-xs text-foreground">
              <input type="checkbox" checked={onlyDiscounted} onChange={event => setOnlyDiscounted(event.target.checked)}
                data-testid="steam-wishlist-only-discounted" className="size-4 accent-[hsl(var(--primary))]"/>
              Jen hry ve slevě
            </label>
            <span className="text-xs text-muted-foreground" data-testid="steam-wishlist-count">
              Zobrazeno {visibleItems.length} z {wishlist.items.length}
            </span>
          </div>
          {wishlist.limited ? <p className="rounded border border-warning/40 p-3 text-xs text-muted-foreground">
            Pro šetrné načítání zobrazujeme prvních {wishlist.items.length} z {wishlist.total} položek.
            Kompletní seznam najdeš přímo na Steamu.
          </p> : null}
          {wishlist.items.length === 0 ? (
            <div className="rounded-lg border border-border bg-panel p-6 text-sm text-muted-foreground">
              Steam nevrátil žádné položky. Wishlist může být prázdný nebo neveřejný.
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="rounded-lg border border-border bg-panel p-6 text-sm text-muted-foreground">
              Žádná hra neodpovídá hledání nebo zvolenému filtru.
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {visibleItems.map(item => {
                const cached = catalogById.get(item.appid)
                const name = item.name || cached?.name || "Steam hra #" + item.appid
                const price = item.price || (cached?.priceFinal != null
                  ? formatPrice(cached.priceFinal, cached.currency, cached.priceFinalText)
                  : null)
                const discount = item.discountPercent ?? cached?.discountPercent ?? null
                return <article key={item.appid} data-testid="steam-wishlist-card"
                  className="overflow-hidden rounded-lg border border-border/80 bg-card">
                  {(item.image || cached?.headerImage) ? (
                    <img loading="lazy"
                      src={`https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${item.appid}/header.jpg`}
                      onError={(event) => {
                        const image = event.currentTarget
                        const fallback = item.image || cached?.headerImage
                        if (fallback && image.src !== fallback) image.src = fallback
                      }}
                      alt={name} className="aspect-[231/87] w-full object-cover"/>
                  ) : <div className="flex aspect-[231/87] items-center justify-center bg-panel text-xs text-muted-foreground">Náhled není dostupný</div>}
                  <div className="space-y-2 p-3">
                    <h2 className="font-display text-sm font-semibold">{name}</h2>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold">{price || "Cena nedostupná"}</span>
                      {typeof discount === "number" && discount > 0 ?
                        <span className="rounded bg-primary px-2 py-1 text-xs font-bold text-primary-foreground">−{discount} %</span> : null}
                    </div>
                    <a href={item.steamUrl} target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-primary hover:underline">
                      Otevřít na Steamu <ExternalLink className="size-3"/>
                    </a>
                  </div>
                </article>
              })}
            </div>
          )}
        </section>
      ) : null}
      {!steamId && !authLoading ? (
        <div className="flex items-start gap-3 rounded-md border border-border bg-panel p-4">
          <Heart className="mt-1 size-5 text-primary"/>
          <p className="text-sm text-muted-foreground">Připoj Steam účet a uvidíš svůj wishlist přímo tady. Tvůj místní SteamRadar seznam přání zůstane nezměněný.</p>
        </div>
      ) : null}
    </div>
  )
}

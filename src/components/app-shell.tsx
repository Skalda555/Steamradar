import { Link, useNavigate, useRouterState } from "@tanstack/react-router"
import {useMemo} from "react"
import {radarFreshMatches} from "../lib/personal-radar"
import {
  AlertTriangle,
  Clock,
  KeyRound,
  Heart,
  LayoutDashboard,
  Loader2,
  Radar,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Tag,
  X,
} from "lucide-react"
import { UserDataProvider, useUserData } from "../lib/user-store"
import { useCatalog } from "../lib/use-catalog"
import { formatDateTime, formatRelative } from "../lib/format"
import { cn } from "../lib/utils"

const NAV = [
  { to: "/", label: "Objevovat", icon: LayoutDashboard },
  { to: "/nejlepsi-shody", label: "Nejlepší shody", icon: Sparkles },
  { to: "/nove-slevy", label: "Aktuální slevy", icon: Tag },
  { to: "/seznam-prani", label: "Seznam přání", icon: Heart },
  { to: "/steam-wishlist", label: "Steam wishlist", icon: Heart },
  { to: "/ceny-klicu", label: "Ceny klíčů", icon: KeyRound },
  { to: "/osobni-radar", label: "Osobní radar", icon: Radar },
  { to: "/nastaveni", label: "Nastavení", icon: Settings },
] as const

export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <UserDataProvider>
      <ShellInner>{children}</ShellInner>
    </UserDataProvider>
  )
}

function ShellInner({ children }: { children: React.ReactNode }) {
  const { state, setFilters } = useUserData()
  const { games, status, syncNow, searchNow, syncing, syncError, mode, fetchedAt } = useCatalog()
  const newRadarCount=useMemo(()=>radarFreshMatches(games,state.profile,state.radar,
    state.ownedGames.map(g=>g.appid),state.dislikedAppids).length,
    [games,state.profile,state.radar,state.ownedGames,state.dislikedAppids])
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (router) => router.location.pathname })

  const syncState = status?.state
  const syncDisabled=status?.syncEnabled===false
  const lastSuccess = syncState?.lastSuccessAt ?? null
  const failed = syncState?.status === "failed"
  const partial = syncState?.status === "partial"

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="sticky top-0 z-40 border-b border-border/70 bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1500px] flex-col gap-3 px-4 py-3 lg:px-6">
          <div className="flex flex-wrap items-center gap-3">
            <Link to="/" className="group flex items-center gap-2.5">
              <span className="flex size-9 items-center justify-center rounded-lg border border-primary/40 bg-primary/10 text-primary">
                <Radar className="size-5" />
              </span>
              <span className="font-display text-lg font-bold tracking-tight">
                Steam<span className="text-primary">Radar</span>
              </span>
            </Link>

            <form
              className="order-3 w-full flex-1 sm:order-none sm:w-auto"
              onSubmit={(event) => {
                event.preventDefault()
                const term=state.filters.search.trim()
                if(term.length>=2)void searchNow(term)
                void navigate({ to: "/" })
              }}
            >
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                <input
                  type="search"
                  value={state.filters.search}
                  onChange={(event) =>
                    setFilters((filters) => ({ ...filters, search: event.target.value }))
                  }
                  placeholder="Hledat hry..."
                  aria-label="Hledat hry"
                  data-testid="header-search"
                  className="h-9 w-full rounded-md border border-border bg-panel pl-9 pr-10 text-sm placeholder:text-muted-foreground/80 focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                />
                {state.filters.search ? (
                  <button type="button" data-testid="clear-search" aria-label="Zrušit vyhledávání"
                    title="Zrušit vyhledávání"
                    onClick={() => setFilters(filters => ({ ...filters, search: "" }))}
                    className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-secondary hover:text-foreground">
                    <X className="size-4" />
                  </button>
                ) : null}
              </div>
            </form>

            <div className="ml-auto flex items-center gap-2">
              <div
                className="hidden items-center gap-2 rounded-md border border-border bg-panel px-2.5 py-1.5 text-xs sm:flex"
                data-testid="sync-status"
                data-state={syncState?.status ?? "unknown"}
                title={`Poslední úspěšná synchronizace: ${formatDateTime(lastSuccess)}`}
              >
                <StatusDot status={syncState?.status ?? "unknown"} />
                <div className="leading-tight">
                  <div className="flex items-center gap-1.5 font-medium">
                    {syncDisabled
                      ? "Live Search · bez ukládání"
                      : syncing
                      ? "Synchronizace běží"
                      : failed
                        ? "Synchronizace selhala"
                        : partial
                          ? "Částečná synchronizace"
                          : "Steam data dostupná"}
                  </div>
                  <div className="flex items-center gap-1 text-muted-foreground">
                    <Clock className="size-3" />
                    {fetchedAt ? formatRelative(fetchedAt) : "vyhledávání na požádání"}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => void syncNow()}
                disabled={syncing}
                title="Načíst aktuální slevy ze Steamu bez ukládání do databáze"
                data-testid="sync-button"
                className="inline-flex h-9 items-center gap-2 rounded-md border border-primary/40 bg-primary/10 px-3 text-sm font-medium text-primary transition-colors hover:bg-primary/20 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {syncing ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <RefreshCw className="size-4" />
                )}
                <span className="hidden sm:inline">{syncing?"Načítám":"Aktuální slevy"}</span>
              </button>
            </div>
          </div>

          <nav className="-mx-1 flex items-center gap-1 overflow-x-auto pb-0.5">
            {NAV.map((item) => {
              const active = pathname === item.to
              return (
                <Link
                  key={item.to}
                  to={item.to}
                  className={cn(
                    "inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-sm font-medium transition-colors",
                    active
                      ? "bg-secondary text-foreground"
                      : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                  )}
                  data-testid={`nav-${item.to.replace("/", "") || "home"}`}
                >
                  <item.icon className="size-4" />
                  {item.label}
                  {item.to==="/osobni-radar"&&newRadarCount>0?<span data-testid="radar-notification-count"
                    className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-bold text-primary-foreground">{newRadarCount}</span>:null}
                </Link>
              )
            })}
          </nav>

          {syncError ? (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              <span>
                {syncError} Zkuste vyhledávání zopakovat. Žádná data se neukládají do databáze.
              </span>
            </div>
          ) : null}
        </div>
      </header>

      <main className="mx-auto max-w-[1500px] px-4 py-6 lg:px-6">{children}</main>

      <footer className="mt-10 border-t border-border/60 px-4 py-6 text-xs text-muted-foreground lg:px-6">
        <div className="mx-auto flex max-w-[1500px] flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <p>
            SteamRadar sleduje pouze oficiální Steam obchod (region ČR). Ceny jsou v měně, kterou
            Steam pro tento region vrací. Nejde o napojení na váš Steam seznam přání.
          </p>
          <p className="shrink-0">
            Data: Steam Store API · tagy: SteamSpy · historická minima nejsou dostupná
          </p>
        </div>
      </footer>
    </div>
  )
}

function StatusDot({ status }: { status: string }) {
  const color =
    status === "success"
      ? "bg-positive"
      : status === "running"
        ? "bg-primary"
        : status === "partial"
          ? "bg-warning"
          : status === "failed"
            ? "bg-destructive"
            : "bg-muted-foreground"
  return <span className={cn("size-2 rounded-full", color)} aria-hidden="true" />
}

import { Outlet, createFileRoute } from "@tanstack/react-router"
import { AppShell } from "../components/app-shell"
import { DetailProvider } from "../lib/detail-context"
import {CatalogProvider} from "../lib/use-catalog"
import { ExchangeRatesProvider } from "../lib/exchange-rates"

export const Route = createFileRoute("/_app")({
  component: AppLayout,
})

function AppLayout() {
  return (
    <CatalogProvider>
      <ExchangeRatesProvider>
      <AppShell>
        <DetailProvider>
          <Outlet />
        </DetailProvider>
      </AppShell>
      </ExchangeRatesProvider>
    </CatalogProvider>
  )
}

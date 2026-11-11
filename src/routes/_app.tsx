import { Outlet, createFileRoute } from "@tanstack/react-router"
import { AppShell } from "../components/app-shell"
import { DetailProvider } from "../lib/detail-context"
import {CatalogProvider} from "../lib/use-catalog"

export const Route = createFileRoute("/_app")({
  component: AppLayout,
})

function AppLayout() {
  return (
    <CatalogProvider>
      <AppShell>
        <DetailProvider>
          <Outlet />
        </DetailProvider>
      </AppShell>
    </CatalogProvider>
  )
}

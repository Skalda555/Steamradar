/** No historical prices are retained in Live Search mode.
 * Deliberately do not query the empty Convex priceObservations table.
 */
export function PriceHistoryPanel(_props:{appid:number;current:number|null;currency:string|null}){
  return <div className="rounded-md border border-border bg-panel/60 p-3" data-testid="observed-price-history">
    <h3 className="text-xs font-semibold">Historie cen je vypnutá</h3>
    <p className="mt-1 text-xs text-muted-foreground">
      SteamRadar nyní načítá jen aktuální cenu ze Steamu na požádání.
      Ceny neukládá do databáze, proto nezobrazuje historická minima ani doporučení „Koupit / Počkat“.
    </p>
  </div>
}

/** Price history remains meaningful without 365 identical daily snapshots per game. */
export const PRICE_HEARTBEAT_MS=30*24*60*60*1000
export const PRICE_RETENTION_MS=365*24*60*60*1000
export const PRICE_PRUNE_BATCH=200
export const PRICE_PRUNE_MAX_BATCHES=20
export type LastObservedPrice={priceCents:number;currency:string;observedAt:number}
export function shouldRecordPrice(
  previous:LastObservedPrice|null,
  next:{priceCents:number;currency:string;observedAt:number},
):boolean {
  if(next.currency!=="EUR"||!Number.isSafeInteger(next.priceCents)||next.priceCents<0
    ||!Number.isFinite(next.observedAt)||next.observedAt<=0)return false
  if(!previous)return true
  if(next.observedAt<=previous.observedAt)return false
  // Always keep real changes; only one heartbeat every 30 days if the price did not change.
  return previous.priceCents!==next.priceCents
    ||previous.currency!==next.currency
    ||next.observedAt-previous.observedAt>=PRICE_HEARTBEAT_MS
}

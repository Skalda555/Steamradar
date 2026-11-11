import {internalAction,internalMutation} from "./_generated/server"
import {internal} from "./_generated/api"
import {v} from "convex/values"
import {PRICE_PRUNE_BATCH,PRICE_PRUNE_MAX_BATCHES,PRICE_RETENTION_MS} from "./price_retention"

/** Time-indexed, bounded cleanup. Nothing newer than 365 days is ever deleted.
 * At most 200 documents/transaction and 4000 total/day to avoid bursts.
 */
export const pruneBatch=internalMutation({
  args:{cutoff:v.number()},
  handler:async(ctx,{cutoff})=>{
    // Fail closed if someone accidentally supplies a future retention boundary.
    if(!Number.isFinite(cutoff)||cutoff>Date.now()-PRICE_RETENTION_MS+60_000)
      throw new Error("Retention cutoff must be at least 365 days old")
    const old=await ctx.db.query("priceObservations")
      .withIndex("by_observed_at",q=>q.lt("observedAt",cutoff))
      .order("asc").take(PRICE_PRUNE_BATCH)
    for(const doc of old)await ctx.db.delete(doc._id)
    return old.length
  },
})
export const dailyRetention=internalAction({
  args:{},
  handler:async ctx=>{
    const cutoff=Date.now()-PRICE_RETENTION_MS
    let deleted=0,batches=0
    for(;batches<PRICE_PRUNE_MAX_BATCHES;batches++){
      const count=await ctx.runMutation(internal.price_retention_jobs.pruneBatch,{cutoff})
      deleted+=count
      if(count<PRICE_PRUNE_BATCH)break
    }
    return {deleted,cutoff,batches:batches+1,maxDeleted:PRICE_PRUNE_BATCH*PRICE_PRUNE_MAX_BATCHES}
  },
})

import {describe,expect,it} from "vitest"
import {shouldRecordPrice,PRICE_HEARTBEAT_MS,PRICE_RETENTION_MS,PRICE_PRUNE_BATCH,PRICE_PRUNE_MAX_BATCHES} from "./price_retention"

describe("price history write budget and bounded retention",()=>{
 const t=Date.UTC(2026,10,10)
 const prev={priceCents:999,currency:"EUR",observedAt:t}
 it("keeps the very first real price and every observed price change",()=>{
  expect(shouldRecordPrice(null,{...prev})).toBe(true)
  expect(shouldRecordPrice(prev,{...prev,observedAt:t+1,priceCents:700})).toBe(true)
  expect(shouldRecordPrice(prev,{...prev,observedAt:t+1,priceCents:1200})).toBe(true)
 })
 it("does not create a daily copy of unchanged prices; allows one after 30 days",()=>{
  expect(shouldRecordPrice(prev,{...prev,observedAt:t+24*3600000})).toBe(false)
  expect(shouldRecordPrice(prev,{...prev,observedAt:t+PRICE_HEARTBEAT_MS-1})).toBe(false)
  expect(shouldRecordPrice(prev,{...prev,observedAt:t+PRICE_HEARTBEAT_MS})).toBe(true)
 })
 it("rejects backwards timestamps and invalid or guessed prices",()=>{
  expect(shouldRecordPrice(prev,{...prev,observedAt:t})).toBe(false)
  expect(shouldRecordPrice(prev,{...prev,observedAt:t-1,priceCents:400})).toBe(false)
  expect(shouldRecordPrice(prev,{...prev,observedAt:t+1,currency:"USD"})).toBe(false)
  expect(shouldRecordPrice(prev,{...prev,observedAt:t+1,priceCents:-1})).toBe(false)
 })
 it("expires only prices older than one year, with bounded batches",()=>{
  expect(PRICE_RETENTION_MS).toBe(365*24*3600000)
  expect(PRICE_PRUNE_BATCH).toBeLessThanOrEqual(200)
  expect(PRICE_PRUNE_BATCH*PRICE_PRUNE_MAX_BATCHES).toBeLessThanOrEqual(4000)
 })
})

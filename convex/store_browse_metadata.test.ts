import { describe, it, expect } from "vitest"
import { decodeBrowseMetadata, decodeBrowseType } from "./store_browse_metadata"

describe("Steam Store verified catalogue metadata",()=>{
  const dict = [{tagid:4474,name:"CRPG"},{tagid:1716,name:"Roguelike"},
    {tagid:3942,name:"Souls-like"}]
  it("correctly classifies real verified Steam item types and refuses unknown",()=>{
    expect(decodeBrowseType(0)).toBe("game")
    expect(decodeBrowseType(4)).toBe("dlc")
    expect(decodeBrowseType(6)).toBe("software")
    expect(decodeBrowseType(8)).toBe(null)
    expect(decodeBrowseType(undefined)).toBe(null)
  })
  it("decodes type, tags and review totals from one official Steam Browse response",()=>{
    expect(decodeBrowseMetadata([{
      appid:1184370,type:0,
      tags:[{tagid:4474,weight:503}],
      reviews:{summary_filtered:{review_count:34657,percent_positive:89}},
    }],dict)).toEqual([{
      appid:1184370,appType:"game",tags:["CRPG"],
      steamTagWeights:[{id:4474,name:"CRPG",weight:503,rank:1}],
      unmappedTagIds:[],reviewCount:34657,reviewPercent:89,
    }])
  })
  it("excludes verified DLC with the same metadata rules as base games",()=>{
    const r=decodeBrowseMetadata([{
      appid:325724,type:4,tags:[{tagid:4474,weight:50}],
      reviews:{summary_filtered:{review_count:4871,percent_positive:90}},
    }],dict)
    expect(r[0].appType).toBe("dlc")
    expect(r[0].reviewCount).toBe(4871)
  })
  it("does not invent scores or known types for incomplete metadata",()=>{
    const r=decodeBrowseMetadata([{
      appid:2868390,type:7,tags:[{tagid:777,weight:2}],
      reviews:{summary_filtered:{review_count:50000}},
    }],dict)
    expect(r[0]).toMatchObject({
      appType:null,tags:[],unmappedTagIds:[777],
      reviewCount:null,reviewPercent:null,
    })
  })
})

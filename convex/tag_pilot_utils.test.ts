import { describe, expect, it } from "vitest"
import { buildTagDictionary, normalizeSteamTags, evaluateTagCoverage } from "./tag_pilot_utils"

describe("official Steam tag enrichment pilot", () => {
  const dictionary = buildTagDictionary([
    {tagid:122, name:"RPG"}, {tagid:4474, english_name:"CRPG"},
    {tagid:6426, name:"Choices Matter"}, {tagid:4182, name:"Singleplayer"},
  ])

  it("maps exact Steam tag IDs to verified English labels and retains weights and order", () => {
    expect(normalizeSteamTags([
      {tagid:122, weight:503},
      {tagid:4474, weight:502},
      {tagid:6426, weight:501},
    ], dictionary).tags).toEqual([
      {id:122,name:"RPG",weight:503,rank:1},
      {id:4474,name:"CRPG",weight:502,rank:2},
      {id:6426,name:"Choices Matter",weight:501,rank:3},
    ])
  })
  it("fails closed for unknown IDs and never guesses labels", () => {
    expect(normalizeSteamTags([{tagid:777777,weight:20}],dictionary))
      .toEqual({tags:[],unmappedTagIds:[777777]})
  })
  it("rejects malformed tags and duplicate IDs without fabricating ranks", () => {
    const result = normalizeSteamTags([
      {tagid:-2,weight:1},{tagid:122,weight:1},{tagid:122,weight:2},
      {tagid:4474,weight:Infinity},{tagid:4182,weight:8}
    ],dictionary)
    expect(result.tags.map(t=>t.id)).toEqual([122,4182])
    expect(result.tags.map(t=>t.rank)).toEqual([1,2])
  })
  it("caps items at configured maximum and reports mapping coverage", () => {
    const result = normalizeSteamTags(Array.from({length:25},(_,i)=>({
      tagid: i===0?122:90000+i,weight:100-i
    })),dictionary)
    expect(result.tags).toHaveLength(1)
    expect(result.unmappedTagIds).toHaveLength(19)
    expect(evaluateTagCoverage([{...result,status:"ok"}])).toEqual({
      total:1,successful:1,mapped:1,unmapped:19,mappingRate:0.05
    })
  })
  it("handles invalid dictionary responses without creating placeholder tags", () => {
    expect(buildTagDictionary({unexpected:true}).size).toBe(0)
    expect(buildTagDictionary([{tagid:1,name:""},{tagid:"2",name:"Oops"}]).size).toBe(0)
  })
})

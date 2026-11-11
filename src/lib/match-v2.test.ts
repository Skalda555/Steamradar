import { expect, it } from "vitest"
import { scoreGame } from "./match"
import { DEFAULT_PROFILE } from "./preferences"
import type { Game } from "./types"

const base: Game = {
 _id:"test",appid:1,name:"game",headerImage:null,
 steamUrl:"https://store.steampowered.com/app/1/",currency:"EUR",
 priceInitial:3000,priceFinal:1500,priceInitialText:null,priceFinalText:null,
 discountPercent:50,reviewPercent:90,reviewCount:15000,reviewLabel:null,
 releaseDateText:null,releaseYear:2024,platforms:["win"],genres:["rpg"],
 genreLabels:["RPG"],tags:[],shortDescription:"Sample description",
 developers:[],publishers:[],appType:"game",isFree:false,categories:[],
 enrichedAt:null,enrichedSource:null,firstSeenAt:0,lastSeenAt:0,source:"test",
}
function withTags(tags: string[], genres: string[] = ["rpg"]): Game {
 return {...base,genres,genreLabels:genres,tagSource:"steam-store-browse",
  tags,steamTagWeights:tags.map((name,i)=>({
   id:i+1,name,weight:400+i,rank:i+1
  }))}
}
it("Match Score V2 ranks verified CRPG tactics above action roguelike",()=>{
 const pathfinder=withTags([
  "RPG","Choices Matter","CRPG","Singleplayer","Romance",
  "Turn-Based Combat","Character Customization","Story Rich","Fantasy",
 ],["rpg","strategy","crpg","turn_based_tactics"])
 const brotato=withTags([
  "Roguelike","Singleplayer","Bullet Hell","Action Roguelike","Local Co-Op",
  "Bullet Heaven","Multiplayer","Survival","Arena Shooter"
 ],["action","casual","rpg"])
 expect(scoreGame(pathfinder,DEFAULT_PROFILE).score!)
  .toBeGreaterThan(scoreGame(brotato,DEFAULT_PROFILE).score!)
})
it("soulslike prominence strongly penalizes TUNIC relative to its neutral variant",()=>{
 const tunic=withTags(["Exploration","Puzzle","Souls-like","Metroidvania",
  "Cute","Action-Adventure","Isometric","Difficult","RPG"],["action","adventure","rpg"])
 const without=withTags(["Exploration","Puzzle","Adventure","Metroidvania",
  "Cute","Action-Adventure","Isometric","Atmospheric","RPG"],["action","adventure","rpg"])
 expect(scoreGame(tunic,DEFAULT_PROFILE).score!).toBeLessThan(
  scoreGame(without,DEFAULT_PROFILE).score!-12)
})
it("prominent visual novels rank below supported tactical RPGs",()=>{
 const visualNovel = withTags(["Visual Novel","Choices Matter","Psychological Horror","Story Rich",
   "Choose Your Own Adventure","Romance","Hand-drawn"],["adventure","rpg"])
 const crpg = withTags(["RPG","CRPG","Turn-Based Combat","Choices Matter"],["rpg","crpg"])
 expect(scoreGame(visualNovel,DEFAULT_PROFILE).score!).toBeLessThan(
   scoreGame(crpg,DEFAULT_PROFILE).score!)
})
it("uncalibrated absolute tag weights do not change score when rank is identical",()=>{
 const game=withTags(["RPG","CRPG","Turn-Based Combat"],["rpg","crpg"])
 expect(scoreGame({...game,steamTagWeights:game.steamTagWeights!.map(t=>({...t,weight:(t.weight??0)*10}))},DEFAULT_PROFILE).score)
  .toBe(scoreGame(game,DEFAULT_PROFILE).score!)
})

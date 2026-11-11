/** Original SteamRadar twenty-game pilot. Static labels are an offline fallback only.
 * Current prices and live game names come from Steam Browse, never from a DB.
 */
export const FEATURED_GAMES = [
  {appid:1184370,name:"Pathfinder: Wrath of the Righteous - Enhanced Edition"},
  {appid:1903340,name:"Clair Obscur: Expedition 33"},
  {appid:252490,name:"Rust"},
  {appid:239140,name:"Dying Light"},
  {appid:3241660,name:"R.E.P.O."},
  {appid:275850,name:"No Man's Sky"},
  {appid:3527290,name:"PEAK"},
  {appid:49520,name:"Borderlands 2"},
  {appid:12210,name:"Grand Theft Auto IV: The Complete Edition"},
  {appid:477160,name:"Human Fall Flat"},
  {appid:812140,name:"Assassin's Creed® Odyssey"},
  {appid:534380,name:"Dying Light 2 Stay Human: Reloaded Edition"},
  {appid:582160,name:"Assassin's Creed® Origins"},
  {appid:1942280,name:"Brotato"},
  {appid:728880,name:"Overcooked! 2"},
  {appid:420530,name:"OneShot"},
  {appid:1285190,name:"Borderlands 4"},
  {appid:678950,name:"DRAGON BALL FighterZ"},
  {appid:1272080,name:"PAYDAY 3"},
  {appid:1562430,name:"DREDGE"},
] as const

export type FeaturedGame = {
  appid:number
  name:string
  steamUrl:string
  priceFinal:number|null
  currency:"EUR"|null
  discountPercent:number
}
export const FALLBACK_FEATURED:FeaturedGame[]=FEATURED_GAMES.map(({appid,name})=>({
  appid,name,steamUrl:"https://store.steampowered.com/app/"+appid+"/",
  priceFinal:null,currency:null,discountPercent:0,
}))

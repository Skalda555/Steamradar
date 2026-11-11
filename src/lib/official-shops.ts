/** Approved first-party/authorized game retailers; no scraping or invented prices. */
export const OFFICIAL_SHOPS=[
  {id:"fanatical",name:"Fanatical",url:"https://www.fanatical.com/en/affiliates",
   host:"fanatical.com",access:"Partnerský katalog přes affiliate program (CJ)"},
  {id:"gmg",name:"Green Man Gaming",url:"https://www.greenmangaming.com/affiliates/",
   host:"greenmangaming.com",access:"Partnerský katalog API po schválení"},
  {id:"humble",name:"Humble Store",url:"https://www.humblebundle.com/",
   host:"humblebundle.com",access:"Partnerská spolupráce / ověření podmínek feedu"},
] as const
export type OfficialStore=typeof OFFICIAL_SHOPS[number]["id"]
export type AuthorizedOffer={
  appid:number;provider:OfficialStore;title:string;priceCents:number;
  currency:"EUR";region:"CZ"|"EU"|"GLOBAL";activation:"Steam";edition:"base";
  productUrl:string;observedAt:number;partnerSource:string
}
export function validateAuthorizedOffer(q:AuthorizedOffer,now=Date.now()):boolean {
  const shop=OFFICIAL_SHOPS.find(s=>s.id===q.provider)
  if(!shop||!Number.isSafeInteger(q.appid)||q.appid<=0
    ||typeof q.title!=="string"||!q.title.trim()||q.title.length>180
    ||!Number.isSafeInteger(q.priceCents)||q.priceCents<=0
    ||q.currency!=="EUR"||q.activation!=="Steam"||q.edition!=="base"
    ||!["CZ","EU","GLOBAL"].includes(q.region)
    ||!Number.isFinite(q.observedAt)||q.observedAt>now
    ||now-q.observedAt>24*60*60*1000
    ||!q.partnerSource?.trim()||q.partnerSource.length>120)return false
  try{
    const url=new URL(q.productUrl)
    if(url.protocol!=="https:" || !(url.hostname===shop.host || url.hostname.endsWith("."+shop.host)))return false
  }catch{return false}
  return !/\b(dlc|expansion|season pass|upgrade|account|gift|preorder)\b/i.test(q.title)
}

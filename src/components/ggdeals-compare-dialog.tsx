import {useEffect,useRef} from "react"
import {ExternalLink,X} from "lucide-react"
import {GGDealsPricePanel} from "./ggdeals-price-panel"

export type ComparedGame={
  appid:number
  name:string
  priceFinal:number|null
  currency:string|null
}
export function GGDealsCompareDialog({game,onClose}:{game:ComparedGame|null;onClose:()=>void}){
  const closeButton=useRef<HTMLButtonElement>(null)
  useEffect(()=>{
    if(!game)return
    closeButton.current?.focus()
    const previous=document.body.style.overflow
    document.body.style.overflow="hidden"
    const onKey=(event:KeyboardEvent)=>{if(event.key==="Escape")onClose()}
    document.addEventListener("keydown",onKey)
    return ()=>{
      document.body.style.overflow=previous
      document.removeEventListener("keydown",onKey)
    }
  },[game,onClose])
  if(!game)return null
  let steamPrice="Cena nezjištěna"
  if(game.priceFinal!==null&&game.currency){
    try{steamPrice=new Intl.NumberFormat("cs-CZ",{style:"currency",currency:game.currency}).format(game.priceFinal/100)}
    catch{steamPrice=(game.priceFinal/100).toFixed(2)+" "+game.currency}
  }
  return <div className="fixed inset-0 z-[80] flex items-center justify-center overflow-y-auto bg-background/85 p-3 backdrop-blur-sm sm:p-6"
    role="presentation" onMouseDown={event=>{if(event.currentTarget===event.target)onClose()}}
    data-testid="ggdeals-compare-overlay">
    <section role="dialog" aria-modal="true" aria-labelledby="compare-game-title" data-testid="ggdeals-compare-dialog"
      className="my-auto max-h-[94vh] w-full max-w-xl space-y-4 overflow-y-auto rounded-xl border border-primary/40 bg-card p-4 shadow-2xl sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Porovnání cen</p>
          <h2 id="compare-game-title" className="mt-1 font-display text-lg font-bold">{game.name}</h2>
          <p className="mt-2 text-sm text-muted-foreground">Steam: <strong className="text-foreground">{steamPrice}</strong></p>
        </div>
        <button ref={closeButton} type="button" onClick={onClose} aria-label="Zavřít porovnání cen"
          data-testid="ggdeals-close-dialog"
          className="rounded-md border border-border p-2 text-muted-foreground hover:text-foreground"><X className="size-4"/></button>
      </div>
      <GGDealsPricePanel key={game.appid} appid={game.appid} autoLoad
        steamPriceCents={game.priceFinal} steamCurrency={game.currency}/>
      <div className="rounded-md border border-border/60 bg-background/40 p-3 text-xs text-muted-foreground">
        Pokud se srovnání přes API nenačte, můžete si nabídky pro tuto hru otevřít
        přímo na GG.deals. Přístup k API nyní vyžaduje potvrzení e-mailu
        a spojení ze serveru může být dočasně nedostupné.
        <a href={`https://gg.deals/steam/app/${game.appid}/`} target="_blank" rel="noopener noreferrer"
          className="mt-2 flex items-center gap-1 font-semibold text-primary">
          Zobrazit nabídky na GG.deals <ExternalLink className="size-3.5"/>
        </a>
      </div>
    </section>
  </div>
}

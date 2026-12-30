"use client";

import Image from "next/image";
import Link from "next/link";
import { useState, useRef, type FormEvent } from "react";
import type { SitePage } from "../projectData";
import { catalog, batteryKit, currency, variantLabel, variantPrice, allocateLine, type CartLine, type CatalogProduct, type Variant } from "../shop/catalog";

const brands = ["All", ...Array.from(new Set(catalog.map(x => x.brand)))];
const primary = "rounded-lg bg-[#991B1B] px-4 py-3 font-bold text-white hover:bg-[#B91C1C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E0C26B] disabled:opacity-40 disabled:cursor-not-allowed";
const secondary = "rounded-lg border border-[#9C7730] px-4 py-3 font-semibold text-[#F9EBD0] hover:bg-[#33251C] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#E0C26B] disabled:opacity-40 disabled:cursor-not-allowed";
const field = "w-full rounded-lg border border-[#565656] bg-[#08090A] px-3 py-2.5 text-white focus:outline-2 focus:outline-[#E0C26B]";
const cartCount = (cart:CartLine[]) => cart.length;
const productFor = (line: CartLine) => catalog.find(p=>p.id===line.productId)!;
const subtotal = (cart: CartLine[]) => cart.reduce((s,l)=>s+variantPrice(productFor(l),l.variant),0);

export default function ToolCatalog({ page }: { page: SitePage }) {
  const [brand, setBrand] = useState("All");
  const [query,setQuery] = useState("");
  const [cart,setCart] = useState<CartLine[]>([]);
  const [variants,setVariants] = useState<Record<string,Variant>>({});
  const [offer,setOffer] = useState<{p:CatalogProduct;variant:Variant}|null>(null);
  const [offerMessage,setOfferMessage] = useState("");
  const [checkoutMessage,setCheckoutMessage] = useState("");
  const [busy,setBusy]=useState(false);
  const [shipping,setShipping]=useState<"pickup"|"ship">("ship");
  const [postal,setPostal]=useState("");
  const cartDialog = useRef<HTMLDialogElement>(null);
  const offerDialog = useRef<HTMLDialogElement>(null);
  const filtered = catalog.filter(p=>(brand==="All"||p.brand===brand) && [p.name,p.brand,p.model??"",...p.unitSkus].join(" ").toLowerCase().includes(query.trim().toLowerCase()));
  const used = new Set(cart.flatMap(x=>[x.unitSku,...(x.accessorySku?[x.accessorySku]:[])]));
  const kitRemaining=batteryKit.unitSkus.filter(x=>!used.has(x)).length;
  function add(p:CatalogProduct,v:Variant,open:boolean) {
    const next=allocateLine(cart,p.id,v);
    if(!next)return;
    setCart([...cart,next]); setCheckoutMessage("");
    if(open)cartDialog.current?.showModal();
  }
  function openOffer(p:CatalogProduct,v:Variant) {
    setOffer({p,variant:v});setOfferMessage("");offerDialog.current?.showModal();
  }
  async function submitOffer(e:FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if(!offer||busy)return;
    const form=new FormData(e.currentTarget);
    setBusy(true);setOfferMessage("");
    try{
      const resp=await fetch("/api/shop/offers",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({
        productId:offer.p.id,variant:offer.variant,amount:String(form.get("amount")??""),email:String(form.get("email")??""),
        fulfillment:String(form.get("fulfillment")??""),location:String(form.get("location")??""),zip:String(form.get("zip")??""),website:String(form.get("website")??"")
      })});
      const data=await resp.json();
      setOfferMessage(resp.ok?"Offer received. Watch your email for a decision.":data.error||"Unable to submit your offer.");
    }catch{setOfferMessage("Unable to submit the offer. Please try again later.");}finally{setBusy(false);}
  }
  async function checkout() {
    if(busy||!cart.length)return;
    if(shipping==="ship"&&!/^\d{5}$/.test(postal)){setCheckoutMessage("Enter a valid five-digit U.S. shipping ZIP code.");return;}
    setBusy(true);setCheckoutMessage("");
    try{
      const resp=await fetch("/api/shop/checkout",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({items:cart.map(l=>({productId:l.productId,variant:l.variant})),fulfillment:shipping,zip:shipping==="ship"?postal:""})});
      const data=await resp.json();
      // The launch gate is deliberately closed. Never trust a browser-provided price or URL.
      setCheckoutMessage(data.error||"Checkout is unavailable in this preview.");
    }catch{setCheckoutMessage("Checkout is unavailable. No payment was taken.");}finally{setBusy(false);}
  }

  return (
    <main className="min-h-screen bg-[#050607] px-4 py-8 text-[#E5E7EB] sm:px-6 md:py-12">
      <div className="mx-auto max-w-7xl">
        <header className="mb-6 rounded-2xl border border-[#9C7730] bg-[#151012] p-6 md:p-10">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#E0C26B]">The Great Biscuit Bailout of 2026</p>
          <h1 className="mt-3 text-4xl font-bold text-[#F9EBD0] md:text-6xl">Tools for sale</h1>
          <p className="mt-3 text-xl font-semibold">Buy a tool. Support a hound.</p>
          <p className="mt-4 max-w-3xl leading-7 text-[#D4D4D8]">Choose your exact configuration and add it to your cart. Local pickup or shipping where available.</p>
          <div className="mt-5 rounded-lg border border-amber-600/45 bg-[#2A2115] p-3 text-sm text-[#F5DEAA]">
            <strong>Preview only:</strong> Fixed asking prices are draft, pending physical inventory and configuration verification. No payments or offers are sent.
          </div>
        </header>
        <section aria-label="Find tools" className="mb-5 flex flex-wrap items-center gap-3">
          <label className="min-w-0 flex-1"><span className="sr-only">Search tools</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search brand, tool, model or SKU" className={field}/></label>
          <button type="button" className={primary} onClick={()=>{setCheckoutMessage("");cartDialog.current?.showModal();}}>Cart ({cartCount(cart)}) · {currency(subtotal(cart))}</button>
        </section>
        <div className="mb-7 flex flex-wrap gap-2" aria-label="Filter by brand">
          {brands.map(b=><button type="button" key={b} aria-pressed={brand===b} onClick={()=>setBrand(b)} className={brand===b?primary:secondary}>{b}</button>)}
        </div>
        <p className="mb-4 text-sm text-[#A1A1AA]">{filtered.length} product types · {filtered.reduce((sum,p)=>sum+p.unitSkus.filter(s=>!used.has(s)).length,0)} physical units not in your cart</p>
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map(p=>{
            const v=variants[p.id]??"standard";const canAdd=!!allocateLine(cart,p.id,v);
            const remaining=p.unitSkus.filter(s=>!used.has(s)).length;
            return <article key={p.id} className="flex flex-col overflow-hidden rounded-xl border border-[#373737] bg-[#141619]">
              {p.photo && <div className="relative aspect-[4/3] bg-[#090A0B]"><Image src={p.photo} alt={p.brand+" "+p.name} fill sizes="(max-width:767px) 100vw, (max-width:1279px) 50vw, 33vw" className="object-contain"/></div>}
              <div className="flex flex-1 flex-col p-5">
                <div className="flex items-center justify-between gap-3"><span className="text-xs font-bold uppercase tracking-[0.18em] text-[#E0C26B]">{p.brand}</span><span className="text-xs text-[#A1A1AA]">{remaining} unit{remaining!==1?"s":""} in draft inventory</span></div>
                <h2 className="mt-3 text-xl font-bold leading-7 text-[#F9EBD0]">{p.name}</h2>
                <p className="mt-2 text-xs text-[#A1A1AA]">{p.model??"Model pending verification"} · {p.unitSkus.join(", ")}</p>
                <p className="mt-2 text-sm text-[#D4D4D8]">{p.condition} · QA pending</p>
                <fieldset className="mt-4 space-y-2"><legend className="mb-2 text-xs font-semibold text-[#D4D4D8]">Configuration</legend>
                <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#494949] p-3">
                  <span className="flex items-center gap-2"><input type="radio" name={"config-"+p.id} checked={v==="standard"} onChange={()=>setVariants({...variants,[p.id]:"standard"})} className="accent-[#C9A24A]"/><span className="text-sm">{variantLabel(p,"standard")}</span></span>
                  <strong className="whitespace-nowrap text-[#E0C26B]">{currency(p.priceCents)}</strong>
                </label>
                {p.bundleEligible && <label className="flex cursor-pointer items-center justify-between gap-2 rounded-lg border border-[#494949] p-3">
                  <span className="flex items-center gap-2"><input type="radio" name={"config-"+p.id} checked={v==="bundle"} onChange={()=>setVariants({...variants,[p.id]:"bundle"})} disabled={kitRemaining===0} className="accent-[#C9A24A]"/><span className="text-sm">Tool + 2.5Ah battery + charger</span></span>
                  <strong className="whitespace-nowrap text-[#E0C26B]">{currency(variantPrice(p,"bundle"))}</strong>
                </label>}
                {p.kind==="tool"&&!p.bundleEligible&&<p className="text-xs text-[#A1A1AA]">Battery/charger options pending verified accessory inventory.</p>}
                </fieldset>
                {p.bundleEligible&&<p className="mt-2 text-xs text-[#A1A1AA]">Shares the same {kitRemaining} separate FLEX starter kit{kitRemaining!==1?"s":""} as battery-only listings; compatibility pending QA.</p>}
                <div className="flex-1"/>
                <div className="mt-5 grid grid-cols-2 gap-2">
                  <button type="button" className={primary} disabled={!canAdd} onClick={()=>add(p,v,true)}>Buy now</button>
                  <button type="button" className={secondary} disabled={!canAdd} onClick={()=>add(p,v,false)}>Add to cart</button>
                </div>
                <p className="mt-3 text-center text-xs text-[#A1A1AA]">* Open to reasonable bids. <button type="button" className="font-semibold text-[#E0C26B] underline underline-offset-2" onClick={()=>openOffer(p,v)}>Make an offer</button></p>
              </div>
            </article>
          })}
        </div>
        {!filtered.length&&<p className="rounded-xl border border-[#353535] p-6 text-[#D4D4D8]">No matching tools. Try a different brand or search term.</p>}
        <p className="mt-7 text-sm text-[#A1A1AA]">* Offers are requests, not sales. If approved, the buyer has 24 hours to pay the agreed purchase price, subject to availability and final shipping/tax calculation. Card payments will be completed on Square&apos;s hosted checkout. {page.note}</p>
        <Link href="/" className="mt-6 inline-flex text-[#E0C26B] underline underline-offset-4">Back to Boobs &amp; Wrenches</Link>
      </div>

      <dialog ref={cartDialog} className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,42rem)] overflow-y-auto rounded-xl border border-[#9C7730] bg-[#141619] p-5 text-[#E5E7EB] backdrop:bg-black/75 sm:p-7">
        <div className="flex items-center justify-between gap-4"><h2 className="text-2xl font-bold text-[#F9EBD0]">Your cart</h2><button type="button" aria-label="Close cart" className={secondary} onClick={()=>cartDialog.current?.close()}>Close</button></div>
        {!cart.length?<p className="mt-5 text-[#A1A1AA]">Your cart is empty.</p>:<>
          <ul className="mt-5 divide-y divide-[#353535]">{cart.map(l=><li key={l.unitSku} className="flex items-start justify-between gap-3 py-4"><div><p className="font-semibold text-[#F9EBD0]">{productFor(l).brand} {productFor(l).name}</p><p className="mt-1 text-xs text-[#A1A1AA]">{variantLabel(productFor(l),l.variant)} · {l.unitSku}{l.accessorySku?" + "+l.accessorySku:""}</p><p className="mt-1 font-bold text-[#E0C26B]">{currency(variantPrice(productFor(l),l.variant))}</p></div><button type="button" className="text-sm text-[#F5DEAA] underline" onClick={()=>{setCart(cart.filter(x=>x.unitSku!==l.unitSku));setCheckoutMessage("");}}>Remove</button></li>)}</ul>
          <div className="mt-3 border-t border-[#353535] pt-4"><p className="flex justify-between text-lg font-bold"><span>Merchandise subtotal</span><span>{currency(subtotal(cart))}</span></p><p className="mt-2 text-xs text-[#A1A1AA]">Shipping and applicable tax are not included; complete total must be shown before payment.</p></div>
          <fieldset className="mt-4 space-y-2"><legend className="text-sm font-semibold">Delivery</legend><label className="flex items-center gap-2"><input type="radio" name="shipping" checked={shipping==="ship"} onChange={()=>setShipping("ship")}/>Ship to me</label><label className="flex items-center gap-2"><input type="radio" name="shipping" checked={shipping==="pickup"} onChange={()=>setShipping("pickup")}/>Local pickup</label></fieldset>
          {shipping==="ship"&&<label className="mt-3 block text-sm">Shipping ZIP code<input className={field+" mt-1"} maxLength={5} inputMode="numeric" autoComplete="postal-code" value={postal} onChange={e=>setPostal(e.target.value)} placeholder="12345"/></label>}
          <button type="button" className={primary+" mt-5 w-full"} disabled={busy} onClick={checkout}>Continue to secure checkout</button>
          <p className="mt-2 text-xs text-[#A1A1AA]">Preview only. Square checkout is intentionally disabled; cart items are not reserved.</p>
        </>}
        {checkoutMessage&&<p role="status" className="mt-4 rounded-lg bg-[#282119] p-3 text-sm text-[#F5DEAA]">{checkoutMessage}</p>}
      </dialog>

      <dialog ref={offerDialog} className="fixed inset-0 m-auto max-h-[90dvh] w-[min(94vw,36rem)] overflow-y-auto rounded-xl border border-[#9C7730] bg-[#141619] p-5 text-[#E5E7EB] backdrop:bg-black/75 sm:p-7">
        <div className="flex items-center justify-between gap-4"><h2 className="text-2xl font-bold text-[#F9EBD0]">Make an offer</h2><button type="button" className={secondary} aria-label="Close offer" onClick={()=>offerDialog.current?.close()}>Close</button></div>
        {offer&&<form key={offer.p.id+offer.variant} onSubmit={submitOffer} className="mt-5 space-y-4">
          <div><p className="text-xs uppercase text-[#A1A1AA]">Tool name</p><p className="font-semibold text-[#F9EBD0]">{offer.p.brand} {offer.p.name}</p><p className="text-xs text-[#A1A1AA]">{offer.p.model??"Model pending verification"} · {offer.p.id}</p></div>
          <div><p className="text-xs uppercase text-[#A1A1AA]">Tool type / configuration</p><p>{variantLabel(offer.p,offer.variant)} · Listed price {currency(variantPrice(offer.p,offer.variant))}</p></div>
          <label className="block text-sm">Your offer (USD)<input name="amount" type="number" step="0.01" min="0.01" max={variantPrice(offer.p,offer.variant)/100} required className={field+" mt-1"} placeholder="Enter amount"/></label>
          <label className="block text-sm">Email for decision and payment link<input name="email" type="email" required maxLength={254} autoComplete="email" className={field+" mt-1"} placeholder="you@example.com"/></label>
          <label className="block text-sm">Fulfillment<select name="fulfillment" defaultValue="ship" className={field+" mt-1"}><option value="ship">Ship to me</option><option value="pickup">Local pickup</option></select></label>
          <label className="block text-sm">Shipping location / pickup city and state<input name="location" required maxLength={100} autoComplete="off" className={field+" mt-1"} placeholder="City, State"/></label>
          <label className="block text-sm">ZIP code (required for shipping)<input name="zip" pattern="[0-9]{5}" maxLength={5} inputMode="numeric" autoComplete="postal-code" className={field+" mt-1"} placeholder="12345"/></label>
          <div aria-hidden="true" className="hidden"><label>Leave blank<input name="website" tabIndex={-1} autoComplete="off"/></label></div>
          <p className="text-xs leading-5 text-[#A1A1AA]">Reasonable offers only. If approved, the agreed price is valid for 24 hours. No full address or card information is collected in this form.</p>
          <button type="submit" className={primary+" w-full"} disabled={busy}>Submit offer</button>
          <p className="text-xs text-[#A1A1AA]">Preview only: submissions are not delivered.</p>
          {offerMessage&&<p role="status" className="rounded-lg bg-[#282119] p-3 text-sm text-[#F5DEAA]">{offerMessage}</p>}
        </form>}
      </dialog>
    </main>
  );
}

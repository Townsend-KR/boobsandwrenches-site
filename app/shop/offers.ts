import { catalog, variantPrice, type Variant } from "./catalog.ts";
export type OfferInput = { productId:string; variant:Variant; amountCents:number; email:string; fulfillment:"ship"|"pickup"; location:string; zip:string };
export function parseOffer(input:unknown): OfferInput | null {
  if(!input || typeof input!=="object")return null;
  const x=input as Record<string,unknown>;
  if(typeof x.productId!=="string" || (x.variant!=="standard"&&x.variant!=="bundle"))return null;
  const p=catalog.find(p=>p.id===x.productId);
  if(!p||(x.variant==="bundle"&&!p.bundleEligible))return null;
  if(typeof x.amount!=="string"||!/^\d{1,5}(?:\.\d{1,2})?$/.test(x.amount))return null;
  const [whole,decimal=""]=x.amount.split(".");
  const amountCents=Number(whole)*100+Number(decimal.padEnd(2,"0"));
  if(amountCents<1||amountCents>variantPrice(p,x.variant)||!Number.isSafeInteger(amountCents))return null;
  if(typeof x.email!=="string"||typeof x.location!=="string"||typeof x.zip!=="string"||typeof x.website!=="string")return null;
  const email=x.email.trim(),location=x.location.trim(),zip=x.zip.trim();
  if(email.length>254||! /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)||/[\r\n]/.test(email))return null;
  if(location.length<2||location.length>100||/[\r\n\x00-\x1f]/.test(location)||x.website!=="")return null;
  if(x.fulfillment!=="ship"&&x.fulfillment!=="pickup")return null;
  if((x.fulfillment==="ship"||zip!=="")&&!/^\d{5}$/.test(zip))return null;
  return {productId:p.id,variant:x.variant,amountCents,email,fulfillment:x.fulfillment,location,zip};
}
export type OfferStatus = "pending"|"approved"|"denied"|"expired"|"paid";
export type ReviewableOffer = {status:OfferStatus; approvedAt?:number; expiresAt?:number};
export function reviewOffer(record:ReviewableOffer,decision:"approve"|"deny",now:number):ReviewableOffer|null {
  if(record.status!=="pending"||!(decision==="approve"||decision==="deny")||!Number.isSafeInteger(now)||now<0)return null;
  return decision==="approve"?{status:"approved",approvedAt:now,expiresAt:now+24*60*60*1000}:{status:"denied"};
}
export function isApprovalValid(record:ReviewableOffer,now:number):boolean {
  return record.status==="approved"&&typeof record.approvedAt==="number"&&typeof record.expiresAt==="number"&&now>=record.approvedAt&&now<record.expiresAt;
}

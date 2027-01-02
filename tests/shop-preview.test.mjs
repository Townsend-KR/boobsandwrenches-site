import {test} from "node:test";
import assert from "node:assert/strict";
import {catalog,allocateLine,validateCart,batteryKit,variantPrice,currency} from "../app/shop/catalog.ts";
import {parseOffer,reviewOffer,isApprovalValid} from "../app/shop/offers.ts";
test("25 physical SKUs and fixed prices; no duplicate SKU",()=>{
  const ids=catalog.flatMap(p=>p.unitSkus);
  assert.equal(ids.length,25);assert.equal(new Set(ids).size,25);
  assert(catalog.every(p=>Number.isSafeInteger(p.priceCents)&&p.priceCents>0));
});
test("three shared FLEX accessory units cannot be placed in two cart lines",()=>{
  const cart=[];
  const standalone=allocateLine(cart,batteryKit.id,"standard");assert(standalone);cart.push(standalone);
  for(const p of catalog.filter(p=>p.bundleEligible).slice(0,2)){const line=allocateLine(cart,p.id,"bundle");assert(line);cart.push(line);}
  assert.equal(allocateLine(cart,batteryKit.id,"standard"),null);
  assert.equal(allocateLine(cart,catalog.filter(p=>p.bundleEligible)[2].id,"bundle"),null);
  assert.equal(new Set(cart.flatMap(l=>[l.unitSku,...(l.accessorySku?[l.accessorySku]:[])])).size,5);
});
test("reject unsupported configuration, tampered prices ignored and stock overrun",()=>{
  assert.equal(allocateLine([], "KOB-001","bundle"),null);
  assert.equal(validateCart([{productId:"FLX-003",variant:"standard"},{productId:"FLX-003",variant:"standard"}]),null);
  const line=validateCart([{productId:"FLX-003",variant:"standard",priceCents:1,unitSku:"fake"}]);
  assert.equal(line[0].unitSku,"FLX-003");
  assert.equal(variantPrice(catalog.find(p=>p.id==="FLX-003"),line[0].variant),14500);
});
const valid={productId:"FLX-001",variant:"standard",amount:"65.50",email:"buyer@example.com",fulfillment:"ship",location:"Town, ST",zip:"12345",website:""};
test("offer validation",()=>{
  assert.equal(parseOffer(valid).amountCents,6550);
  for(const edits of [{amount:"0"},{amount:"1e2"},{amount:"80.01"},{email:"x\r\n@example.com"},{zip:"abcde"},{website:"bot"},{productId:"KOB-001",variant:"bundle"},{amount:"0.001"}])assert.equal(parseOffer({...valid,...edits}),null);
});
test("approval expires at exactly 24 hours and cannot be extended by repeated approval",()=>{
  const t=1000000,approved=reviewOffer({status:"pending"},"approve",t);
  assert.equal(approved.expiresAt,t+86400000);
  assert(isApprovalValid(approved,t+86399999));assert(!isApprovalValid(approved,t+86400000));
  assert.equal(reviewOffer(approved,"approve",t+1000),null);
  assert.equal(reviewOffer({status:"pending"},"deny",t).status,"denied");
});

test("integer cents render as USD, including bundle and cart totals",()=>{
  const radio=catalog.find(p=>p.id==="FLX-004");
  assert.equal(radio.priceCents,11000);
  assert.equal(currency(radio.priceCents),"$110.00");
  assert.equal(currency(batteryKit.priceCents),"$70.00");
  assert.equal(currency(variantPrice(radio,"bundle")),"$180.00");
  assert.equal(currency(variantPrice(radio,"standard")+batteryKit.priceCents),"$180.00");
  assert.equal(currency(0),"$0.00");
  assert.equal(currency(6550),"$65.50");
});

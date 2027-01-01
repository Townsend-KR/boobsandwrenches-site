import { test } from "node:test";
import assert from "node:assert/strict";
import { quoteSandbox, sandboxAuthorized, sandboxAuthorizationFailure, sandboxConfig, sandboxPayPal } from "../app/shop/paypal-sandbox.ts";
import { POST } from "../app/api/shop/paypal/sandbox/route.ts";

const runId="7ab942f0-d27f-46af-9701-a16b73ceb9bb";
const items=[{productId:"FLX-004",variant:"bundle",priceCents:1,unitSku:"fake"}];
const quote=quoteSandbox(items,runId);
const id="TEST1234567890123", captureId="CAPTURE1234567890";
const config={clientId:"test-client",clientSecret:"test-secret",returnOrigin:"https://example-preview.vercel.app"};
const baseEnv={VERCEL_ENV:"preview",PAYPAL_SANDBOX_ENABLED:"true",PAYPAL_SANDBOX_TEST_KEY:"a".repeat(64),PAYPAL_SANDBOX_CLIENT_ID:"test-client",PAYPAL_SANDBOX_CLIENT_SECRET:"test-secret",VERCEL_URL:"example-preview.vercel.app"};
const order=(status="APPROVED",amount="180.00",ref=quote.reference)=>({id,intent:"CAPTURE",status,purchase_units:[{reference_id:"bnw-sandbox",custom_id:ref,amount:{currency_code:"USD",value:amount},...(status==="COMPLETED"?{payments:{captures:[{id:captureId,status:"COMPLETED",amount:{currency_code:"USD",value:amount}}]}}:{})}]});
const json=x=>Response.json(x);
function mock({state="APPROVED",amount="180.00",ref=quote.reference,href="https://www.sandbox.paypal.com/checkoutnow?token="+id,fail=false}={}){
  const calls=[];
  const transport=async(url,init)=>{
    const u=new URL(url);assert.equal(u.origin,"https://api-m.sandbox.paypal.com");
    assert.equal(init.redirect,"error");
    calls.push({path:u.pathname,method:init.method,body:init.body?String(init.body):"",headers:init.headers});
    if(u.pathname==="/v1/oauth2/token")return json({access_token:"test-only-token",token_type:"Bearer"});
    if(u.pathname==="/v2/checkout/orders")return json({id,links:[{rel:"payer-action",href}]});
    if(u.pathname.endsWith("/capture")){
      if(fail)return new Response(null,{status:503});
      state="COMPLETED";return json({id,status:state});
    }
    return json(order(state,amount,ref));
  };
  return {calls,client:sandboxPayPal(config,transport)};
}
test("sandbox is disabled in production, without opt-in, or without correct owner token",async()=>{
  const bearer="Bearer "+baseEnv.PAYPAL_SANDBOX_TEST_KEY;
  assert(sandboxAuthorized(baseEnv,bearer));
  for(const env of [{...baseEnv,VERCEL_ENV:"production"},{...baseEnv,VERCEL_ENV:"development"},{...baseEnv,PAYPAL_SANDBOX_ENABLED:"false"},{...baseEnv,PAYPAL_SANDBOX_TEST_KEY:"weak"},{}]){
    assert(!sandboxAuthorized(env,bearer));
  }
  assert(!sandboxAuthorized(baseEnv,"Bearer wrong"));
  assert.throws(()=>sandboxConfig({...baseEnv,VERCEL_URL:"evil.example"}));
  const response=await POST(new Request("https://example-preview.vercel.app/api/shop/paypal/sandbox",{method:"POST"}));
  assert.equal(response.status,404);
});
test("sandbox prices are canonical cents, not client values; shared inventory validation remains active",()=>{
  assert.equal(quote.cents,18000);assert.equal(quote.value,"180.00");
  assert.equal(quoteSandbox([{productId:"NOPE",variant:"standard"}],runId),null);
  assert.equal(quoteSandbox(items,"bad"),null);
  assert.equal(quoteSandbox([...items,...items],runId),null);
  assert.notEqual(quote.reference,quoteSandbox([{productId:"FLX-004",variant:"standard"}],runId).reference);
});
test("OAuth and create order use sandbox only, correct amount, stable idempotency, and validated approval link",async()=>{
  const m=mock();
  const a=await m.client.create(quote);assert.equal(a.amount,"180.00");
  assert.equal(a.approvalUrl,"https://www.sandbox.paypal.com/checkoutnow?token="+id);
  const createCall=m.calls.find(c=>c.path==="/v2/checkout/orders");
  const body=JSON.parse(createCall.body);
  assert.equal(body.purchase_units[0].amount.value,"180.00");assert.equal(body.intent,"CAPTURE");
  assert.equal(body.payment_source.paypal.experience_context.shipping_preference,"NO_SHIPPING");
  assert.equal(body.payment_source.paypal.experience_context.return_url,config.returnOrigin+"/tools-for-sale");
  await m.client.create(quote);
  const ids=m.calls.filter(c=>c.path==="/v2/checkout/orders").map(c=>c.headers["PayPal-Request-Id"]);
  assert.equal(ids[0],ids[1]);assert(ids[0].length<=38);
  await assert.rejects(mock({href:"https://www.paypal.com/checkoutnow?token="+id}).client.create(quote));
  await assert.rejects(mock({amount:"18000.00"}).client.create(quote));
});
test("capture checks approval, stored order reference and amount, and reconciles completed retries",async()=>{
  for(const options of [{state:"CREATED"},{amount:"1.00"},{ref:"wrong-order"}]){
    const m=mock(options);await assert.rejects(m.client.capture(id,quote));
    assert(!m.calls.some(c=>c.path.endsWith("/capture")));
  }
  const m=mock();
  const result=await m.client.capture(id,quote);
  assert.equal(result.status,"COMPLETED");assert.equal(result.amount,"180.00");
  const again=await m.client.capture(id,quote);assert.equal(again.captureId,captureId);
  assert.equal(m.calls.filter(c=>c.path.endsWith("/capture")).length,1);
  const capture=m.calls.find(c=>c.path.endsWith("/capture"));
  assert(capture.headers["PayPal-Request-Id"].length<=38);
  await assert.rejects(mock({fail:true}).client.capture(id,quote));
});

test("authorization diagnostics classify rejected access without disclosing secrets",()=>{
  const bearer="Bearer "+baseEnv.PAYPAL_SANDBOX_TEST_KEY;
  assert.equal(sandboxAuthorizationFailure({},bearer),"not_preview");
  assert.equal(sandboxAuthorizationFailure({...baseEnv,PAYPAL_SANDBOX_ENABLED:"false"},bearer),"opt_in_not_true");
  assert.equal(sandboxAuthorizationFailure({...baseEnv,PAYPAL_SANDBOX_TEST_KEY:undefined},bearer),"owner_key_missing");
  assert.equal(sandboxAuthorizationFailure({...baseEnv,PAYPAL_SANDBOX_TEST_KEY:"weak"},bearer),"owner_key_too_short");
  assert.equal(sandboxAuthorizationFailure(baseEnv,null),"bearer_missing");
  assert.equal(sandboxAuthorizationFailure(baseEnv,"Bearer wrong"),"owner_key_mismatch");
  assert.equal(sandboxAuthorizationFailure(baseEnv,bearer),null);
});
test("authorized check confirms local configuration without a provider request",async()=>{
  const saved=Object.fromEntries(Object.keys(baseEnv).map(k=>[k,process.env[k]]));
  const oldFetch=globalThis.fetch;
  const origin="https://example-preview.vercel.app";
  const req=()=>new Request(origin+"/api/shop/paypal/sandbox",{method:"POST",headers:{"Content-Type":"application/json",Origin:origin,Authorization:"Bearer "+baseEnv.PAYPAL_SANDBOX_TEST_KEY},body:JSON.stringify({action:"check"})});
  try {
    Object.assign(process.env,baseEnv);
    globalThis.fetch=()=>{throw Error("Network must not be used for check");};
    const r=await POST(req());
    assert.equal(r.status,200);
    assert.deepEqual(await r.json(),{sandbox:true,status:"READY_FOR_TEST"});
    delete process.env.PAYPAL_SANDBOX_CLIENT_SECRET;
    assert.equal((await POST(req())).status,502);
    process.env.PAYPAL_SANDBOX_ENABLED="false";
    const denied=await POST(req());
    assert.equal(denied.status,404);
    assert.deepEqual(await denied.json(),{error:"Not found."});
  } finally {
    globalThis.fetch=oldFetch;
    for(const [k,v] of Object.entries(saved)) if(v===undefined) delete process.env[k]; else process.env[k]=v;
  }
});

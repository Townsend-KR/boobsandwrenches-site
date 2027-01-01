import {test} from "node:test";
import assert from "node:assert/strict";
import {Script} from "node:vm";
import {GET} from "../app/shop-sandbox/route.ts";
import {POST as retailCheckout} from "../app/api/shop/checkout/route.ts";

test("checkout QA page fails closed and never includes the sandbox key or client secret",async()=>{
  const env={VERCEL_ENV:"preview",PAYPAL_SANDBOX_ENABLED:"true",PAYPAL_SANDBOX_TEST_KEY:"owner-key-".repeat(10),PAYPAL_SANDBOX_CLIENT_ID:"test-client-id",PAYPAL_SANDBOX_CLIENT_SECRET:"test-client-secret",VERCEL_URL:"example-preview.vercel.app"};
  const saved=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));
  try{
    Object.assign(process.env,env,{VERCEL_ENV:"production"});
    assert.equal((await GET()).status,404);
    Object.assign(process.env,env,{PAYPAL_SANDBOX_ENABLED:"false"});
    assert.equal((await GET()).status,404);
    Object.assign(process.env,env,{PAYPAL_SANDBOX_TEST_KEY:"short"});
    assert.equal((await GET()).status,404);
    Object.assign(process.env,env);
    const response=await GET();
    assert.equal(response.status,200);
    assert.match(response.headers.get("cache-control"),/no-store/);
    assert.match(response.headers.get("x-robots-tag"),/noindex/);
    const html=await response.text();
    for(const value of [env.PAYPAL_SANDBOX_TEST_KEY,env.PAYPAL_SANDBOX_CLIENT_ID,env.PAYPAL_SANDBOX_CLIENT_SECRET]) assert(!html.includes(value));
    assert.match(html,/type="password"/);
    assert.match(html,/createPayPalGuestOneTimePaymentSession/);
    assert.match(html,/www\.sandbox\.paypal\.com\/web-sdk\/v6\/core/);
    assert(!/<script[^>]+src=/i.test(html),"No provider script loads until the owner unlocks the test");
    assert(!/localStorage|sessionStorage|console\.log/.test(html));
    const script=html.match(/<script nonce="([^"]+)">([\s\S]+)<\/script>/);
    assert(script);
    assert(response.headers.get("content-security-policy").includes("nonce-"+script[1]));
    assert.doesNotThrow(()=>new Script(script[2]));
    const next=await GET();
    assert.notEqual(next.headers.get("content-security-policy"),response.headers.get("content-security-policy"));
    // Even while this test page is enabled, normal storefront checkout stays locked.
    const origin="https://example-preview.vercel.app";
    const checkout=await retailCheckout(new Request(origin+"/api/shop/checkout",{
      method:"POST",headers:{"Content-Type":"application/json",Origin:origin},
      body:JSON.stringify({items:[{productId:"FLX-004",variant:"standard"}],fulfillment:"pickup"})
    }));
    assert.equal(checkout.status,503);
  }finally{
    for(const [k,v] of Object.entries(saved)) if(v===undefined) delete process.env[k]; else process.env[k]=v;
  }
});

test("browser guest flow creates only one order and captures the matching order; duplicate capture uses the same session",async()=>{
  const keys=["VERCEL_ENV","PAYPAL_SANDBOX_ENABLED","PAYPAL_SANDBOX_TEST_KEY","PAYPAL_SANDBOX_CLIENT_ID","PAYPAL_SANDBOX_CLIENT_SECRET","VERCEL_URL"];
  const saved=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
  Object.assign(process.env,{VERCEL_ENV:"preview",PAYPAL_SANDBOX_ENABLED:"true",PAYPAL_SANDBOX_TEST_KEY:"a".repeat(64),PAYPAL_SANDBOX_CLIENT_ID:"test-client",PAYPAL_SANDBOX_CLIENT_SECRET:"test-secret",VERCEL_URL:"example-preview.vercel.app"});
  let source;
  try{
    source=(await (await GET()).text()).match(/<script nonce="[^"]+">([\s\S]+)<\/script>/)[1];
  } finally {
    for(const k of keys) {
      if(saved[k]===undefined) delete process.env[k]; else process.env[k]=saved[k];
    }
  }
  const makeElement=()=>({
    hidden:false, disabled:false, textContent:"", value:"", dataset:{}, children:[], listeners:{},
    addEventListener(event,fn){this.listeners[event]=fn;},
    appendChild(child){this.children.push(child); if(child.onload) child.onload();},
  });
  for(const scenario of ["complete","cancel","capture-failure","atlas-complete","atlas-cancel"]){
    const atlas=scenario.startsWith("atlas-"), cancelled=scenario.endsWith("cancel");
    const createAction=atlas?"qa-create":"sdk-create", captureAction=atlas?"qa-capture":"capture", inspectAction=atlas?"qa-inspect":"inspect";
    const elements=Object.fromEntries(["unlock","owner-key","notice","methods","result","retry","inspect","reset","unlock-button","amount","eligibility","release-qa","run-id","ledger-mode"].map(id=>[id,makeElement()]));
    elements["owner-key"].value="owner-test-key";
    const orderId="TEST1234567890123", captureId="CAPTURE1234567890";
    const requests=[];
    const sdk={
      findEligibleMethods:async()=>({isEligible:method=>method==="card"}),
      async createPayPalGuestOneTimePaymentSession(callbacks){
        return {start:async(_options,orderPromise)=>{
          const order=await orderPromise;
          assert.equal(order.orderId,orderId);
          if(cancelled) return callbacks.onCancel();
          await callbacks.onApprove({orderId});
          callbacks.onComplete();
        }};
      },
    };
    const win={paypal:{createInstance:async options=>{
      assert.equal(options.clientId,"test-client");
      assert(options.components.includes("paypal-guest-payments"));
      return sdk;
    }},location:{reload(){}},confirm:()=>true};
    const context={
      window:win,document:{
        getElementById:id=>elements[id],
        createElement:()=>makeElement(),head:makeElement()
      },crypto,
      fetch:async(path,init)=>{
        assert.equal(path,"/api/shop/paypal/sandbox");
        assert.equal(init.headers.Authorization,"Bearer owner-test-key");
        const body=JSON.parse(init.body);
        requests.push(body);
        const common={sandbox:true,amount:"110.00",currency:"USD"};
        if(body.action==="sdk-config")return Response.json({...common,clientId:"test-client",...(atlas?{inventoryLedger:true}:{})});
        if(body.action===createAction)return Response.json({...common,orderId,...(atlas?{reservationStatus:"order_created",reservedSkus:["FLX-004"]}:{})});
        if(body.action===captureAction){
          assert.equal(body.orderId,orderId);
          if(scenario==="capture-failure"&&requests.filter(x=>x.action===captureAction).length===1)return new Response(null,{status:502});
          return Response.json({...common,orderId,captureId,status:"COMPLETED",...(atlas?{reservationStatus:"completed",reservedSkus:["FLX-004"]}:{})});
        }
        if(body.action===inspectAction)return Response.json({...common,orderId,status:"CREATED"});
        if(body.action==="qa-cancel"||body.action==="qa-reset")return Response.json({...common,orderId,status:cancelled?"CREATED":"COMPLETED",reservationStatus:cancelled?"cancelled":"qa_reset",reservedSkus:["FLX-004"]});
        throw Error("Unexpected request");
      },
    };
    new Script(source).runInNewContext(context);
    await elements.unlock.listeners.submit({preventDefault(){}});
    assert.equal(elements["owner-key"].value,"");
    assert.match(elements.eligibility.textContent,/Guest card: available/);
    const guest=elements.methods.children[0].children[0];
    await guest.listeners.click();
    await guest.listeners.click();
    assert.equal(requests.filter(x=>x.action===createAction).length,1);
    if(cancelled){
      assert.equal(requests.filter(x=>x.action===captureAction).length,0);
      assert.match(elements.notice.textContent,/cancelled/);
      await elements.inspect.listeners.click();
      assert.match(elements.result.textContent,/CREATED/);
    } else {
      if(scenario==="capture-failure") assert.match(elements.notice.textContent,/not verified/);
      elements.retry.listeners.click();
      await new Promise(resolve=>setImmediate(resolve));
      assert.equal(requests.filter(x=>x.action===captureAction).length,2);
      assert.match(elements.result.textContent,/COMPLETED/);
      assert.match(elements.result.textContent,new RegExp(captureId));
      assert.match(elements.notice.textContent,/completed/);
    }
    if(atlas){
      assert.match(elements["ledger-mode"].textContent,/Atlas QA reservations active/);
      await elements["release-qa"].listeners.click();
      assert.equal(requests.at(-1).action,cancelled?"qa-cancel":"qa-reset");
      assert.match(elements.notice.textContent,/QA stock released/);
      assert.equal(elements.retry.hidden,true);
    }
    assert.equal(new Set(requests.map(x=>x.runId)).size,1);
  }
});

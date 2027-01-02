import {test} from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {catalog} from "../app/shop/catalog.ts";
import {quoteSandbox} from "../app/shop/paypal-sandbox.ts";
import {makeQaCheckout,qaQuote,QaConflict} from "../app/shop/qa-ledger.ts";
import {POST} from "../app/api/shop/paypal/sandbox/route.ts";

const inventory=catalog.flatMap(p=>p.unitSkus.map(sku=>({_id:sku,sku,quantity:1,status:"Needs verification",pricing:{currency:"USD",draftAskCents:p.priceCents}})));
const radio=[{productId:"FLX-004",variant:"standard",priceCents:1,unitSku:"UNTRUSTED"}];
const request=(items=radio)=>{const run=randomUUID();return {run,items,quote:qaQuote(items,run)};};
function memory(rows=inventory) {
  let docs=new Map(), tail=Promise.resolve();
  const store={atomic(fn){
    const operation=tail.then(async()=>{
      const snapshot=structuredClone(docs);
      const tx={
        async get(id){return structuredClone(snapshot.get(id)??null);},
        async inventory(skus){return structuredClone(rows.filter(r=>skus.includes(r.sku)));},
        async locked(skus){return skus.filter(s=>snapshot.has("stock:"+s));},
        async insert(doc){if(snapshot.has(doc._id))throw Object.assign(Error("duplicate"),{code:11000});snapshot.set(doc._id,structuredClone(doc));},
        async save(doc){assert(snapshot.has(doc._id));snapshot.set(doc._id,structuredClone(doc));},
        async unlock(id,owner){assert.equal(snapshot.get(id)?.owner,owner);snapshot.delete(id);},
      };
      const result=await fn(tx);docs=snapshot;return result;
    });
    tail=operation.catch(()=>{});return operation;
  }};
  return {store,docs:()=>docs};
}
function paypal({createFail=false,captureFail=false,badAmount=false}={}) {
  const orders=new Map(), byQuote=new Map(), calls=[];
  let seq=0;
  const receipt=row=>({sandbox:true,orderId:row.id,currency:"USD",amount:badAmount?"0.01":row.quote.value,status:row.status,...(row.captureId?{captureId:row.captureId}:{})});
  return {calls,orders,
    async createForSdk(quote){
      calls.push("create");
      if(createFail){createFail=false;throw Error("simulated create response loss");}
      let row=byQuote.get(quote.reference);
      if(!row){const id="QAORDER"+String(++seq).padStart(10,"0");row={id,quote,status:"CREATED"};orders.set(id,row);byQuote.set(quote.reference,row);}
      return {sandbox:true,orderId:row.id,amount:quote.value,currency:"USD"};
    },
    async inspect(id,quote){calls.push("inspect");const row=orders.get(id);assert.equal(row.quote.reference,quote.reference);return receipt(row);},
    async capture(id,quote){calls.push("capture");const row=orders.get(id);assert.equal(row.quote.reference,quote.reference);
      if(row.status!=="COMPLETED"){assert.equal(row.status,"APPROVED");row.status="COMPLETED";row.captureId="QACAPTURE"+id.slice(7);}
      if(captureFail){captureFail=false;throw Error("simulated lost capture response");}
      return receipt(row);
    },
  };
}
const create=(qa,r)=>qa.create(r.items,r.run,r.quote);
const stored=(m,r)=>m.docs().get("reservation:"+r.run);
test("QA uses distinct provider references, server cents and physical identity",()=>{
  const r=request(); assert.equal(r.quote.cents,11000);assert.match(r.quote.reference,/^bnw-qa-/);
  assert.notEqual(r.quote.reference,quoteSandbox(r.items,r.run).reference);
});
test("concurrent checkout for one physical SKU yields one reservation and one provider order",async()=>{
  const m=memory(), p=paypal(), qa=makeQaCheckout(m.store,p);
  const a=request(),b=request();
  const rs=await Promise.allSettled([create(qa,a),create(qa,b)]);
  assert.equal(rs.filter(x=>x.status==="fulfilled").length,1);
  assert.equal(rs.filter(x=>x.status==="rejected"&&x.reason instanceof QaConflict).length,1);
  assert.equal(p.calls.filter(x=>x==="create").length,1); assert.equal(m.docs().size,3);
  const winner=rs[0].status==="fulfilled"?a:b;
  const retry=await create(qa,winner);assert.equal(retry.orderId,stored(m,winner).orderId);
  assert.equal(p.calls.filter(x=>x==="create").length,1);
  assert.equal(m.docs().get("stock:FLX-004").owner,"reservation:"+winner.run);
});
test("standalone accessory kits and bundles share the same finite physical SKU locks",async()=>{
  const m=memory(),p=paypal(),qa=makeQaCheckout(m.store,p);
  const requests=[request([{productId:"FLX-001",variant:"bundle"}]),request([{productId:"FLX-001",variant:"bundle"}]),request([{productId:"FLX-014",variant:"standard"}])];
  const rs=await Promise.all(requests.map(r=>create(qa,r)));
  const skus=rs.flatMap(x=>x.reservedSkus);
  assert.equal(new Set(skus).size,5);
  assert.deepEqual(skus.filter(x=>["FLX-014","FLX-015","FLX-016"].includes(x)).sort(),["FLX-014","FLX-015","FLX-016"]);
  await assert.rejects(create(qa,request([{productId:"FLX-005",variant:"bundle"}])),QaConflict);
  assert(!m.docs().has("stock:FLX-005")); // no partial checkout
});
test("missing, sold, or different-price inventory fails closed before provider request",async()=>{
  for(const variant of [{quantity:0},{status:"Sold"},{pricing:{currency:"USD",draftAskCents:1}}]){
    const rows=inventory.map(x=>x.sku==="FLX-004"?{...x,...variant}:x);
    const m=memory(rows),p=paypal(),qa=makeQaCheckout(m.store,p);
    await assert.rejects(create(qa,request()),QaConflict);assert.equal(p.calls.length,0);assert.equal(m.docs().size,0);
  }
});
test("failed create retains reservation; same run retries without creating a second stock hold",async()=>{
  const m=memory(),p=paypal({createFail:true}),qa=makeQaCheckout(m.store,p),r=request();
  await assert.rejects(create(qa,r));assert.equal(stored(m,r).state,"held");
  await assert.rejects(create(qa,request()),QaConflict);
  const result=await create(qa,r);assert.equal(result.reservationStatus,"order_created");
  assert.equal(m.docs().size,3);
});
test("lost capture response retains lock; later authoritative read reconciles the same capture",async()=>{
  const m=memory(),p=paypal({captureFail:true}),qa=makeQaCheckout(m.store,p),r=request();
  const order=await create(qa,r);
  await assert.rejects(qa.capture(r.run,r.quote,"UNRELATEDORDER123"),QaConflict);
  assert.equal(p.calls.filter(x=>x==="capture").length,0);
  p.orders.get(order.orderId).status="APPROVED";
  await assert.rejects(qa.capture(r.run,r.quote,order.orderId));
  assert.equal(stored(m,r).state,"capture_pending");assert(m.docs().has("stock:FLX-004"));
  await assert.rejects(qa.release(r.run,r.quote,order.orderId,false),QaConflict);
  assert.equal(stored(m,r).state,"capture_pending");
  const inspected=await qa.inspect(r.run,r.quote,order.orderId);
  assert.equal(inspected.status,"COMPLETED");assert.equal(inspected.reservationStatus,"completed");
  const retry=await qa.capture(r.run,r.quote,order.orderId);assert.equal(retry.captureId,inspected.captureId);
  assert.equal([...m.docs().values()].filter(x=>x.kind==="capture-claim").length,1);
  const reset=await qa.release(r.run,r.quote,order.orderId,true);
  assert.equal(reset.reservationStatus,"qa_reset");assert(!m.docs().has("stock:FLX-004"));
  assert.equal(stored(m,r).captureId,inspected.captureId);
  await assert.rejects(qa.capture(r.run,r.quote,order.orderId),QaConflict);
  await create(qa,request()); // simulation only, audit record survives
});
test("cancelled unpaid order closes only its own locks, rejects later capture, and may release a new QA buyer",async()=>{
  const m=memory(),p=paypal(),qa=makeQaCheckout(m.store,p),r=request();
  const order=await create(qa,r);
  await assert.rejects(qa.capture(r.run,r.quote,order.orderId),QaConflict);
  assert.equal(stored(m,r).state,"order_created");
  p.orders.get(order.orderId).status="APPROVED";
  await assert.rejects(qa.release(r.run,r.quote,order.orderId,false),QaConflict);
  p.orders.get(order.orderId).status="CREATED";
  const cancelled=await qa.release(r.run,r.quote,order.orderId,false);
  assert.equal(cancelled.reservationStatus,"cancelled");
  assert.equal((await qa.release(r.run,r.quote,order.orderId,false)).reservationStatus,"cancelled");
  assert(!m.docs().has("stock:FLX-004"));
  await assert.rejects(qa.capture(r.run,r.quote,order.orderId),QaConflict);
  await create(qa,request());
});
test("provider amount mismatch cannot settle or release stock",async()=>{
  const m=memory(),p=paypal({badAmount:true}),qa=makeQaCheckout(m.store,p),r=request();
  const order=await create(qa,r);p.orders.get(order.orderId).status="APPROVED";
  await assert.rejects(qa.capture(r.run,r.quote,order.orderId),QaConflict);
  assert.equal(stored(m,r).state,"order_created");
  assert(m.docs().has("stock:FLX-004"));
});
test("Atlas QA API actions require explicit opt-in plus preview authorization",async()=>{
  const vals={VERCEL_ENV:"preview",PAYPAL_SANDBOX_ENABLED:"true",PAYPAL_SANDBOX_TEST_KEY:"a".repeat(64),PAYPAL_SANDBOX_CLIENT_ID:"test-client",PAYPAL_SANDBOX_CLIENT_SECRET:"test-secret",VERCEL_URL:"example-preview.vercel.app",BNW_ATLAS_QA_ENABLED:"false"};
  const old=Object.fromEntries(Object.keys(vals).map(k=>[k,process.env[k]]));
  const r=request(),origin="https://example-preview.vercel.app";
  const req=(action)=>new Request(origin+"/api/shop/paypal/sandbox",{method:"POST",headers:{Origin:origin,"Content-Type":"application/json",Authorization:"Bearer "+vals.PAYPAL_SANDBOX_TEST_KEY},body:JSON.stringify({action,runId:r.run,items:r.items})});
  try {
    Object.assign(process.env,vals);
    assert.equal((await POST(req("qa-create"))).status,404);
    process.env.BNW_ATLAS_QA_ENABLED="true";
    assert.equal((await POST(req("sdk-create"))).status,409);
    process.env.VERCEL_ENV="production";
    assert.equal((await POST(req("qa-create"))).status,404);
  }finally{for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v;}
});

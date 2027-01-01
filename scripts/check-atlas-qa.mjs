// Run from the existing allowlisted Codespace. No PayPal network calls.
// Default: read-only; --provision creates ONLY the empty QA ledger collection;
// --exercise writes test reservation/claim/lock docs and retains closed audit records.
import {MongoClient} from "mongodb";
import {randomUUID} from "node:crypto";
import assert from "node:assert/strict";
import {qaMongoUri,storeForClient} from "../app/shop/atlas-qa-store.ts";
import {makeQaCheckout,qaQuote,QA_DATABASE,QA_COLLECTION,QaConflict} from "../app/shop/qa-ledger.ts";

const args=process.argv.slice(2);
if(args.some(a=>!["--provision","--exercise"].includes(a)) || args.length>1){
  console.error("Usage: node scripts/check-atlas-qa.mjs [--provision | --exercise]");process.exit(1);
}
let client;
const runs=[];
try{
  client=new MongoClient(qaMongoUri(process.env),{maxPoolSize:3,minPoolSize:0,serverSelectionTimeoutMS:5000,connectTimeoutMS:5000,tls:true});
  await client.connect();
  const db=client.db(QA_DATABASE);
  await db.command({ping:1});
  const inventory=db.collection("inventory");
  const ledger=db.collection(QA_COLLECTION);
  const count=await inventory.countDocuments();
  let exists=await db.listCollections({name:QA_COLLECTION},{nameOnly:true}).hasNext();
  if(args[0]==="--provision"&&!exists){
    await db.createCollection(QA_COLLECTION);exists=true;
    console.log("Created isolated QA ledger; no inventory writes.");
  }
  console.log(JSON.stringify({database:QA_DATABASE,inventoryCount:count,qaLedgerExists:exists,mode:args[0]??"read-only"}));
  if(args[0]==="--exercise"){
    if(!exists)throw Error("Provision the QA ledger first");
    const sku="FLX-004";
    const before=await inventory.findOne({_id:sku});
    assert(before);
    if(await ledger.findOne({_id:"stock:"+sku}))throw Error("Test SKU already reserved; reconcile it first");
    const items=[{productId:sku,variant:"standard"}];
    const orders=new Map();
    const provider={
      async createForSdk(quote){
        let row=[...orders.values()].find(x=>x.quote.reference===quote.reference);
        if(!row){const id="QAT"+randomUUID().replaceAll("-","").slice(0,24).toUpperCase();row={id,quote,status:"CREATED"};orders.set(id,row);}
        return {sandbox:true,orderId:row.id,amount:quote.value,currency:"USD"};
      },
      async capture(id,quote){
        const row=orders.get(id);
        assert(row.quote.reference===quote.reference);
        row.status="COMPLETED";
        row.captureId??="QAC"+randomUUID().replaceAll("-","").slice(0,24).toUpperCase();
        return this.inspect(id,quote);
      },
      async inspect(id,quote){
        const row=orders.get(id);assert(row.quote.reference===quote.reference);
        return {sandbox:true,orderId:id,status:row.status,currency:"USD",amount:quote.value,...(row.captureId?{captureId:row.captureId}:{})};
      }
    };
    const qa=makeQaCheckout(storeForClient(client),provider);
    const requests=[randomUUID(),randomUUID()].map(run=>({run,quote:qaQuote(items,run)}));
    runs.push(...requests.map(x=>x.run));
    console.log("QA test run IDs:",runs.join(", "));
    let winner;
    try {
      const outcomes=await Promise.allSettled(requests.map(r=>qa.create(items,r.run,r.quote)));
      assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1);
      const i=outcomes.findIndex(x=>x.status==="fulfilled");
      winner={...requests[i],order:outcomes[i].value.orderId};
      const loser=outcomes[1-i];
      assert(loser.status==="rejected" && loser.reason instanceof QaConflict);
      assert.equal(orders.size,1);
      console.log("CONCURRENT_SINGLE_SKU_PASS");
      orders.get(winner.order).status="APPROVED";
      const paid=await qa.capture(winner.run,winner.quote,winner.order);
      const repeated=await qa.capture(winner.run,winner.quote,winner.order);
      assert.equal(paid.captureId,repeated.captureId);
      assert.equal(repeated.reservationStatus,"completed");
      const durable=await ledger.findOne({_id:"reservation:"+winner.run});
      assert.equal(durable.captureId,paid.captureId);
      assert.equal(durable.state,"completed");
      console.log("ATLAS_RECONCILIATION_AND_REPLAY_PASS");
    }finally{
      // Reconcile and release only this test's simulated order; do not delete audit rows.
      for(const req of requests){
        const row=await ledger.findOne({_id:"reservation:"+req.run});
        if(!row?.orderId||!orders.has(row.orderId))continue;
        const payment=orders.get(row.orderId);
        if(payment.status==="COMPLETED"){
          await qa.inspect(req.run,req.quote,row.orderId);
          await qa.release(req.run,req.quote,row.orderId,true);
        }else if(payment.status==="CREATED"){
          await qa.release(req.run,req.quote,row.orderId,false);
        }
      }
    }
    assert.equal(await ledger.countDocuments({_id:"stock:"+sku,owner:{$in:runs.map(r=>"reservation:"+r)}}),0);
    assert.deepEqual(await inventory.findOne({_id:sku}),before);
    console.log("ATLAS_QA_PASS — real inventory unchanged; no PayPal network calls");
  }
}catch(error){
  // Avoid MongoDB exception text, URI, stack or customer data in output.
  console.error("ATLAS_QA_NOT_VERIFIED:",error?.name??"Error");
  if(runs.length)console.error("Inspect test run IDs before rerunning:",runs.join(", "));
  process.exitCode=1;
}finally{if(client)await client.close();}

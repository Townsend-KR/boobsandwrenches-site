// A narrowly scoped Atlas adapter for the owner-only sandbox QA ledger.
// Keep the database name and cluster pinned. Never log credentials or query data.
import { MongoClient, type Collection, type ClientSession } from "mongodb";
import { qaProxyOptions } from "./atlas-qa-proxy.ts";
import { atlasFailureCategory } from "./atlas-qa-diagnostic.ts";
import { QA_COLLECTION, QA_DATABASE, type QaDocument, type QaStore, type QaTransaction } from "./qa-ledger.ts";

const HOST = "bnw-commerce.ajeowbf.mongodb.net";
let active: Promise<MongoClient> | undefined;

export function qaMongoUri(env: NodeJS.ProcessEnv) {
  const raw = env.MONGODB_URI;
  if (!raw || raw !== raw.trim()) throw Error("QA MongoDB URI not configured or malformed");
  const parsed = new URL(raw);
  if (parsed.protocol !== "mongodb+srv:" || parsed.hostname !== HOST || !parsed.username || !parsed.password ||
      parsed.port || parsed.hash || [...parsed.searchParams].some(([key]) => /^proxy/i.test(key)) || [...parsed.searchParams].some(([key,value]) => ["tls","ssl"].includes(key.toLowerCase()) && value.toLowerCase() !== "true") ||
      [...parsed.searchParams].some(([key,value]) => /^(tlsAllowInvalidCertificates|tlsAllowInvalidHostnames|tlsInsecure)$/i.test(key) && value.toLowerCase() !== "false"))
    throw Error("QA connection must use the pinned TLS Atlas cluster");
  return raw;
}
async function connection(env: NodeJS.ProcessEnv) {
  if (!active) {
    let uri: string;
    let proxy: ReturnType<typeof qaProxyOptions>;
    try { uri = qaMongoUri(env); }
    catch { console.warn("BNW_ATLAS_QA_DIAG", "uri-validation", "invalid"); throw Error("QA Atlas connection unavailable"); }
    try { proxy = qaProxyOptions(env); }
    catch { console.warn("BNW_ATLAS_QA_DIAG", "proxy-validation", "invalid"); throw Error("QA Atlas connection unavailable"); }
    let client: MongoClient;
    try { client = new MongoClient(uri, {
      ...proxy, // Required for Preview; never fall back to direct Atlas access.
      // This is owner-only QA on one free-tier replica set from serverless Vercel.
      // Reuse the warm client and keep each tiny function pool bounded.
      maxPoolSize: 3, minPoolSize: 0, maxIdleTimeMS: 30_000,
      // Fail closed promptly on the restricted firewall or missing connectivity.
      serverSelectionTimeoutMS: 5_000, connectTimeoutMS: 5_000, tls: true,
    }); } catch (error) {
      console.warn("BNW_ATLAS_QA_DIAG", "driver-initialization", atlasFailureCategory(error));
      throw Error("QA Atlas connection unavailable");
    }
    active = client.connect().catch(async (error: unknown) => {
      console.warn("BNW_ATLAS_QA_DIAG", "connect", atlasFailureCategory(error));
      active = undefined;
      await client.close().catch(()=>{});
      throw Error("QA Atlas connection unavailable");
    });
  }
  return active;
}
async function translate(client: MongoClient, session: ClientSession): Promise<QaTransaction> {
  const db=client.db(QA_DATABASE);
  const ledger: Collection<QaDocument & {owner?:string}>=db.collection(QA_COLLECTION);
  return {
    get: id=>ledger.findOne({_id:id},{session}),
    inventory: async skus=>db.collection<{_id:string;sku:string;quantity:number;status:string;pricing?:{draftAskCents?:number;currency?:string}}>("inventory")
      .find({_id:{$in:skus}},{session,projection:{_id:1,sku:1,quantity:1,status:1,"pricing.currency":1,"pricing.draftAskCents":1}}).toArray(),
    locked: async skus => (await ledger.find({_id:{$in:skus.map(sku=>"stock:"+sku)},kind:"stock-lock"},{session,projection:{_id:1}}).toArray()).map(doc=>doc._id.slice(6)),
    async insert(doc) { await ledger.insertOne(doc,{session}); },
    async save(doc) {
      const r=await ledger.replaceOne({_id:doc._id,kind:"reservation"},doc,{session});
      if (r.matchedCount!==1) throw Error("QA reservation missing");
    },
    async unlock(id,owner) {
      const r=await ledger.deleteOne({_id:id,kind:"stock-lock",owner},{session});
      if(r.deletedCount!==1) throw Error("QA stock lock missing");
    },
  };
}
export function storeForClient(client: MongoClient): QaStore {
  return {
    async atomic<T>(fn: (tx: QaTransaction)=>Promise<T>) {
      // WithTransaction retries transient write conflicts and commits atomically.
      // Never perform PayPal/network side effects inside this callback.
      return client.withSession(session=>session.withTransaction(
        async ()=>fn(await translate(client,session)),
        {readConcern:{level:"snapshot"},writeConcern:{w:"majority"},readPreference:"primary",maxCommitTimeMS:8_000},
      ));
    },
  };
}
export async function atlasQaStore(env: NodeJS.ProcessEnv): Promise<QaStore> {
  if (env.VERCEL_ENV !== "preview" || env.PAYPAL_SANDBOX_ENABLED !== "true" || env.BNW_ATLAS_QA_ENABLED !== "true")
    throw Error("QA Atlas ledger disabled");
  const client=await connection(env);
  // Do not implicitly create a collection on first purchase. Owner must provision it.
  let collectionExists: boolean;
  try { collectionExists=await client.db(QA_DATABASE).listCollections({name:QA_COLLECTION},{nameOnly:true}).hasNext(); }
  catch (error) {
    console.warn("BNW_ATLAS_QA_DIAG", "ledger-discovery", atlasFailureCategory(error));
    throw Error("QA Atlas connection unavailable");
  }
  if (!collectionExists) {
    console.warn("BNW_ATLAS_QA_DIAG", "ledger-discovery", "missing");
    throw Error("QA ledger collection not provisioned");
  }
  return storeForClient(client);
}

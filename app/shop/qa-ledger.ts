// Sandbox-only reservation state machine. No mutations to the inventory collection.
// A single MongoDB transaction creates the reservation and its per-SKU unique _id locks.
import { batteryKit, catalog, validateCart, type CartLine } from "./catalog.ts";
import { quoteSandbox } from "./paypal-sandbox.ts";

export const QA_DATABASE = "bnw_commerce_sandbox";
export const QA_COLLECTION = "checkout_reservations_qa";
export type Quote = NonNullable<ReturnType<typeof quoteSandbox>>;
// A distinct provider custom_id prevents smoke-test actions from capturing a
// ledger-backed order even when the ledger flag is subsequently disabled.
export function qaQuote(items: unknown, runId: unknown): Quote | null {
  const quote=quoteSandbox(items,runId);
  return quote ? {...quote,reference:quote.reference.replace(/^bnw-sandbox-/,"bnw-qa-")} : null;
}
export type QaState = "held" | "order_created" | "capture_pending" | "completed" | "cancelled" | "qa_reset";
type InventoryUnit = { _id: string; sku: string; quantity: number; status: string; pricing?: { draftAskCents?: number; currency?: string } };
type Reservation = {
  _id: string; kind: "reservation"; runId: string; quote: Quote;
  lines: CartLine[]; skus: string[]; state: QaState; createdAt: Date; updatedAt: Date;
  orderId?: string; captureId?: string;
};
type Claim = { _id: string; kind: "stock-lock" | "order-claim" | "capture-claim"; owner: string; createdAt: Date };
export type QaDocument = Reservation | Claim;
export type QaTransaction = {
  get(id: string): Promise<QaDocument | null>;
  inventory(skus: string[]): Promise<InventoryUnit[]>;
  locked(skus: string[]): Promise<string[]>;
  insert(doc: QaDocument): Promise<void>;
  save(doc: Reservation): Promise<void>;
  unlock(id: string, owner: string): Promise<void>;
};
export type QaStore = { atomic<T>(fn: (tx: QaTransaction) => Promise<T>): Promise<T> };
type Receipt = {sandbox: boolean; orderId: string; currency: string; amount: string; status: string; captureId?: string};
type Payment = {
  createForSdk(quote: Quote): Promise<{sandbox: boolean; orderId: string; amount: string; currency: string}>;
  inspect(id: unknown, quote: Quote): Promise<Receipt>;
  capture(id: unknown, quote: Quote): Promise<Receipt>;
};
export class QaConflict extends Error {}
const ID = /^[A-Z0-9]{10,32}$/;
const reservationId = (runId: string) => "reservation:" + runId.toLowerCase();
const lockId = (sku: string) => "stock:" + sku;
const claimId = (type: "order" | "capture", id: string) => type + ":" + id;
function asReservation(doc: QaDocument | null): Reservation {
  if (doc?.kind !== "reservation") throw new QaConflict("QA reservation not found.");
  return doc;
}
function assertQuote(row: Reservation, quote: Quote) {
  if (row.quote.reference !== quote.reference || row.quote.cents !== quote.cents || row.quote.value !== quote.value)
    throw new QaConflict("QA cart does not match reservation.");
}
function assertPayment(data: Receipt, row: Reservation) {
  if (!data.sandbox || data.orderId !== row.orderId || data.currency !== "USD" || data.amount !== row.quote.value)
    throw new QaConflict("QA payment does not match reservation.");
}
const isReleased = (state: QaState) => state === "cancelled" || state === "qa_reset";
const isDuplicate = (error: unknown) => !!error && typeof error === "object" && "code" in error && error.code === 11000;
const update = (row: Reservation, fields: Partial<Reservation>): Reservation => ({...row, ...fields, updatedAt: new Date()});

// Allocation is recomputed on the server, from real imported unit identity/price plus
// isolated QA locks. Pending seller verification is allowed ONLY in this simulation.
async function allocate(tx: QaTransaction, requested: CartLine[]): Promise<CartLine[]> {
  const groups = new Set(requested.flatMap(l=>[l.productId,...(l.variant==="bundle"?[batteryKit.id]:[])]));
  const products = catalog.filter(p=>groups.has(p.id));
  const allSkus = products.flatMap(p=>p.unitSkus);
  const inventory = new Map((await tx.inventory(allSkus)).map(d => [d._id, d]));
  const used = new Set<string>();
  const locked = new Set(await tx.locked(allSkus));
  const candidates = new Map<string, string[]>();
  for (const p of products) {
    const usable: string[] = [];
    for (const sku of p.unitSkus) {
      const unit = inventory.get(sku);
      if (!unit || unit.sku !== sku || unit.quantity !== 1 ||
          !["Needs verification", "Available"].includes(unit.status) ||
          unit.pricing?.currency !== "USD" || unit.pricing.draftAskCents !== p.priceCents) continue;
      if (!locked.has(sku)) usable.push(sku);
    }
    candidates.set(p.id, usable);
  }
  const lines: CartLine[] = [];
  for (const line of requested) {
    const unitSku = candidates.get(line.productId)?.find(sku => !used.has(sku));
    if (!unitSku) throw new QaConflict("Requested QA inventory is unavailable or its price needs reconciliation.");
    used.add(unitSku);
    const accessorySku = line.variant === "bundle" ? candidates.get(batteryKit.id)?.find(sku => !used.has(sku)) : undefined;
    if (line.variant === "bundle" && !accessorySku) throw new QaConflict("No shared QA battery/charger kit is available.");
    if (accessorySku) used.add(accessorySku);
    lines.push({productId: line.productId, variant: line.variant, unitSku, ...(accessorySku ? {accessorySku} : {})});
  }
  return lines;
}

async function verifyLocks(tx: QaTransaction, row: Reservation) {
  for (const sku of row.skus) {
    const lock = await tx.get(lockId(sku));
    if (!lock || lock.kind !== "stock-lock" || lock.owner !== row._id) throw new QaConflict("QA stock ownership is inconsistent.");
  }
}
async function claim(tx: QaTransaction, kind: Claim["kind"], id: string, owner: string) {
  const existing = await tx.get(id);
  if (existing) {
    if (existing.kind !== kind || existing.owner !== owner) throw new QaConflict("QA payment or stock is already assigned.");
    return;
  }
  await tx.insert({_id:id,kind,owner,createdAt:new Date()});
}
function summary(row: Reservation) {
  return {reservationId:row.runId, reservationStatus:row.state, reservedSkus:row.skus};
}
async function read(store: QaStore, runId: string, quote: Quote) {
  return store.atomic(async tx => {
    const row = asReservation(await tx.get(reservationId(runId)));
    assertQuote(row, quote);
    return row;
  });
}

export function makeQaCheckout(store: QaStore, provider: Payment) {
  async function reserve(items: unknown, runId: string, quote: Quote) {
    // Revalidate the cart here; never accept an allocation from the browser.
    const requested = validateCart(items);
    if (!requested) throw new QaConflict("Invalid QA cart.");
    const canonical = qaQuote(items, runId);
    if (!canonical || canonical.reference !== quote.reference || canonical.cents !== quote.cents || canonical.value !== quote.value)
      throw new QaConflict("Invalid QA quote.");
    // An _id duplicate can occur in competing transactions; re-read the locks and
    // try alternate units. No payment API call happens inside a DB transaction.
    for (let attempt=0; attempt<4; attempt++) {
      try {
        return await store.atomic(async tx => {
          const id = reservationId(runId);
          const previous = await tx.get(id);
          if (previous) {
            const row = asReservation(previous); assertQuote(row,quote);
            if (isReleased(row.state)) throw new QaConflict("This QA reservation has been closed.");
            await verifyLocks(tx,row);
            return row;
          }
          const lines = await allocate(tx,requested);
          const skus = lines.flatMap(l=>[l.unitSku,...(l.accessorySku?[l.accessorySku]:[])]).sort();
          const now = new Date();
          const row: Reservation = {_id:id,kind:"reservation",runId:runId.toLowerCase(),quote,lines,skus,state:"held",createdAt:now,updatedAt:now};
          for (const sku of skus) await claim(tx,"stock-lock",lockId(sku),id);
          await tx.insert(row);
          return row;
        });
      } catch(error) {
        if (!isDuplicate(error)) throw error;
      }
    }
    throw new QaConflict("Concurrent QA stock reservation; retry.");
  }
  async function bindOrder(runId: string, quote: Quote, id: string) {
    if (!ID.test(id)) throw new QaConflict("Invalid QA order ID.");
    return store.atomic(async tx => {
      const row = asReservation(await tx.get(reservationId(runId))); assertQuote(row,quote);
      if (isReleased(row.state)) throw new QaConflict("QA reservation closed.");
      await verifyLocks(tx,row);
      if (row.orderId) {
        if (row.orderId !== id) throw new QaConflict("QA order already bound.");
        return row;
      }
      if (row.state !== "held") throw new QaConflict("QA reservation is not ready.");
      await claim(tx,"order-claim",claimId("order",id),row._id);
      const next=update(row,{orderId:id,state:"order_created"});
      await tx.save(next); return next;
    });
  }
  async function startCapture(runId: string, quote: Quote, id: unknown) {
    return store.atomic(async tx => {
      const row = asReservation(await tx.get(reservationId(runId))); assertQuote(row,quote);
      if (typeof id !== "string" || id !== row.orderId || !["order_created","capture_pending","completed"].includes(row.state))
        throw new QaConflict("QA order is not reserved for capture.");
      await verifyLocks(tx,row);
      if (row.state !== "order_created") return row;
      const next=update(row,{state:"capture_pending"});await tx.save(next);return next;
    });
  }
  async function settle(runId: string, quote: Quote, receipt: Receipt) {
    return store.atomic(async tx => {
      const row=asReservation(await tx.get(reservationId(runId))); assertQuote(row,quote); assertPayment(receipt,row);
      if (!["order_created","capture_pending","completed"].includes(row.state) ||
          receipt.status !== "COMPLETED" || typeof receipt.captureId !== "string" || !ID.test(receipt.captureId))
        throw new QaConflict("QA capture is not completed.");
      await verifyLocks(tx,row);
      if (row.state === "completed") {
        if (row.captureId !== receipt.captureId) throw new QaConflict("QA capture ID mismatch.");
        return row;
      }
      await claim(tx,"capture-claim",claimId("capture",receipt.captureId),row._id);
      const next=update(row,{state:"completed",captureId:receipt.captureId}); await tx.save(next);return next;
    });
  }
  return {
    async create(items: unknown, runId: string, quote: Quote) {
      let row=await reserve(items,runId,quote);
      if (row.orderId) {
        if (row.state !== "order_created") throw new QaConflict("Existing QA order must be reconciled.");
        return {sandbox:true,orderId:row.orderId,amount:row.quote.value,currency:"USD",...summary(row)};
      }
      const payment=await provider.createForSdk(row.quote);
      if (!payment.sandbox || payment.currency !== "USD" || payment.amount !== row.quote.value)
        throw new QaConflict("Unexpected QA order.");
      row=await bindOrder(runId,quote,payment.orderId);
      return {...payment,...summary(row)};
    },
    async capture(runId: string, quote: Quote, id: unknown) {
      const before=await read(store,runId,quote);
      if (typeof id !== "string" || id !== before.orderId || isReleased(before.state)) throw new QaConflict("QA order mismatch.");
      // Prevent an unapproved capture attempt from pinning a cancellable order.
      const status=await provider.inspect(id,before.quote); assertPayment(status,before);
      if (status.status === "COMPLETED") {
        const completed=await settle(runId,quote,status);
        return {...status,...summary(completed)};
      }
      if (status.status !== "APPROVED") throw new QaConflict("QA buyer has not approved payment.");
      const row=await startCapture(runId,quote,id);
      // A timeout leaves capture_pending and SKU locks intact. Retry the same
      // provider order with its existing idempotency key, never create a new one.
      const receipt=await provider.capture(row.orderId,row.quote);
      const completed=await settle(runId,quote,receipt);
      return {...receipt,...summary(completed)};
    },
    async inspect(runId: string, quote: Quote, id: unknown) {
      const row=await read(store,runId,quote);
      if (typeof id !== "string" || id !== row.orderId) throw new QaConflict("QA order mismatch.");
      const receipt=await provider.inspect(id,row.quote); assertPayment(receipt,row);
      if (receipt.status === "COMPLETED" && !isReleased(row.state)) {
        const completed=await settle(runId,quote,receipt);
        return {...receipt,...summary(completed)};
      }
      return {...receipt,...summary(row)};
    },
    async release(runId: string, quote: Quote, id: unknown, reset: boolean) {
      const row=await read(store,runId,quote);
      if (typeof id !== "string" || id !== row.orderId) throw new QaConflict("QA order mismatch.");
      const receipt=await provider.inspect(id,row.quote); assertPayment(receipt,row);
      const state: QaState = reset ? "qa_reset" : "cancelled";
      return store.atomic(async tx => {
        const current=asReservation(await tx.get(row._id)); assertQuote(current,quote); assertPayment(receipt,current);
        if (current.state === state) return {...receipt,...summary(current)};
        // Cancellation only before ANY capture attempt; a paid QA order can only
        // reset the isolated simulation after its existing capture is reverified.
        if (reset ? current.state !== "completed" || receipt.status !== "COMPLETED" || receipt.captureId !== current.captureId
          : current.state !== "order_created" || !["CREATED","VOIDED","PAYER_ACTION_REQUIRED"].includes(receipt.status))
          throw new QaConflict("QA stock cannot be safely released; reconcile the payment first.");
        await verifyLocks(tx,current);
        for (const sku of current.skus) await tx.unlock(lockId(sku),current._id);
        const next=update(current,{state});await tx.save(next);
        return {...receipt,...summary(next)};
      });
    },
  };
}

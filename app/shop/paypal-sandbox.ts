// Server-only PayPal sandbox transport. Never import this from client components.
// This module intentionally has no live endpoint or real inventory side effects.
import { createHash, timingSafeEqual } from "node:crypto";
import { catalog, validateCart, variantPrice } from "./catalog.ts";

type Json = Record<string, unknown>;
type Quote = { reference: string; cents: number; value: string };
type Config = { clientId: string; clientSecret: string; returnOrigin: string };
const API = "https://api-m.sandbox.paypal.com";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ORDER = /^[A-Z0-9]{10,32}$/;
const hash = (s: string) => createHash("sha256").update(s).digest("hex");
const asRecord = (x: unknown): Json => {
  if (!x || typeof x !== "object" || Array.isArray(x)) throw Error("Invalid PayPal response");
  return x as Json;
};
const single = (x: unknown): Json => {
  if (!Array.isArray(x) || x.length !== 1) throw Error("Unexpected purchase units or captures");
  return asRecord(x[0]);
};
// Diagnostic categories contain no environment values, hashes, or request headers.
export function sandboxAuthorizationFailure(env: NodeJS.ProcessEnv, authorization: string | null): string | null {
  if (env.VERCEL_ENV !== "preview") return "not_preview";
  if (env.PAYPAL_SANDBOX_ENABLED !== "true") return "opt_in_not_true";
  const key = env.PAYPAL_SANDBOX_TEST_KEY;
  if (!key) return "owner_key_missing";
  if (key.length < 32) return "owner_key_too_short";
  if (!authorization || !authorization.startsWith("Bearer ")) return "bearer_missing";
  if (!timingSafeEqual(Buffer.from(hash(authorization.slice(7)), "hex"), Buffer.from(hash(key), "hex"))) return "owner_key_mismatch";
  return null;
}
export function sandboxAuthorized(env: NodeJS.ProcessEnv, authorization: string | null): boolean {
  return sandboxAuthorizationFailure(env, authorization) === null;
}
export function sandboxConfig(env: NodeJS.ProcessEnv): Config {
  const clientId = env.PAYPAL_SANDBOX_CLIENT_ID;
  const clientSecret = env.PAYPAL_SANDBOX_CLIENT_SECRET;
  const host = env.VERCEL_URL;
  if (!clientId || !clientSecret || !host || !/^[a-z0-9-]+\.vercel\.app$/.test(host)) throw Error("Sandbox configuration incomplete");
  return { clientId, clientSecret, returnOrigin: "https://" + host };
}
export function quoteSandbox(items: unknown, runId: unknown): Quote | null {
  if (typeof runId !== "string" || !UUID.test(runId)) return null;
  const cart = validateCart(items);
  if (!cart) return null;
  const cents = cart.reduce((sum, line) => sum + variantPrice(catalog.find(p => p.id === line.productId)!, line.variant), 0);
  if (!Number.isSafeInteger(cents) || cents < 1) return null;
  return { reference: "bnw-sandbox-" + runId.toLowerCase() + "-" + hash(JSON.stringify(cart)).slice(0, 16), cents, value: (cents / 100).toFixed(2) };
}
function assertAmount(value: unknown, quote: Quote) {
  const amount = asRecord(value);
  if (amount.currency_code !== "USD" || amount.value !== quote.value) throw Error("PayPal sandbox amount mismatch");
}
function assertOrder(order: Json, id: string, quote: Quote) {
  if (order.id !== id || order.intent !== "CAPTURE") throw Error("Unexpected PayPal order");
  const unit = single(order.purchase_units);
  if (unit.reference_id !== "bnw-sandbox" || unit.custom_id !== quote.reference) throw Error("PayPal sandbox reference mismatch");
  assertAmount(unit.amount, quote);
  return unit;
}
function paid(order: Json, id: string, quote: Quote) {
  const unit = assertOrder(order, id, quote);
  if (order.status !== "COMPLETED") throw Error("Sandbox order is not completed");
  const capture = single(asRecord(unit.payments).captures);
  if (capture.status !== "COMPLETED" || typeof capture.id !== "string" || !ORDER.test(capture.id)) throw Error("Sandbox capture is not complete");
  assertAmount(capture.amount, quote);
  return { sandbox: true, orderId: id, captureId: capture.id, amount: quote.value, currency: "USD", status: "COMPLETED" };
}
function approvalUrl(value: unknown, id: string) {
  if (!Array.isArray(value)) throw Error("Sandbox approval link missing");
  for (const raw of value) {
    const link = asRecord(raw);
    if ((link.rel !== "approve" && link.rel !== "payer-action") || typeof link.href !== "string") continue;
    const url = new URL(link.href);
    if (url.protocol !== "https:" || url.hostname !== "www.sandbox.paypal.com" || url.username || url.password || url.port || url.searchParams.get("token") !== id) throw Error("Unexpected sandbox approval URL");
    return url.href;
  }
  throw Error("Sandbox approval link missing");
}
export function sandboxPayPal(config: Config, transport: typeof fetch = fetch) {
  async function request(path: string, init: RequestInit): Promise<Json> {
    const response = await transport(API + path, { ...init, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10000) });
    if (!response.ok) throw Error("PayPal sandbox request failed");
    return asRecord(await response.json());
  }
  async function token() {
    const res = await request("/v1/oauth2/token", {
      method: "POST", headers: { Authorization: "Basic " + Buffer.from(config.clientId + ":" + config.clientSecret).toString("base64"), "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" }, body: "grant_type=client_credentials",
    });
    if (typeof res.access_token !== "string" || !res.access_token || res.token_type !== "Bearer") throw Error("Invalid sandbox access token");
    return res.access_token;
  }
  async function orders(access: string, path: string, method: "GET" | "POST", body?: Json, operationId?: string) {
    return request("/v2/checkout/orders" + path, {
      method, headers: { Authorization: "Bearer " + access, Accept: "application/json", ...(method === "POST" ? { "Content-Type": "application/json", Prefer: "return=representation", "PayPal-Request-Id": operationId! } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
  }
  return {
    // SDK v6 binds the eligible payment source during its own approval flow.
    // Do not preselect the PayPal wallet or require a redirect approval URL here.
    async createForSdk(quote: Quote) {
      const access = await token();
      const result = await orders(access, "", "POST", {
        intent: "CAPTURE",
        purchase_units: [{ reference_id: "bnw-sandbox", custom_id: quote.reference, description: "BNW sandbox test only - no fulfillment", amount: { currency_code: "USD", value: quote.value } }],
      }, hash("sdk-create:" + quote.reference).slice(0, 36));
      if (typeof result.id !== "string" || !ORDER.test(result.id)) throw Error("Invalid sandbox order ID");
      const order = await orders(access, "/" + result.id, "GET");
      assertOrder(order, result.id, quote);
      return { sandbox: true, orderId: result.id, amount: quote.value, currency: "USD" };
    },
    async inspect(id: unknown, quote: Quote) {
      if (typeof id !== "string" || !ORDER.test(id)) throw Error("Invalid sandbox order ID");
      const order = await orders(await token(), "/" + id, "GET");
      assertOrder(order, id, quote);
      if (order.status === "COMPLETED") return paid(order, id, quote);
      if (typeof order.status !== "string") throw Error("Invalid sandbox order status");
      return { sandbox: true, orderId: id, status: order.status, amount: quote.value, currency: "USD" };
    },
    async create(quote: Quote) {
      const access = await token();
      const result = await orders(access, "", "POST", {
        intent: "CAPTURE",
        purchase_units: [{ reference_id: "bnw-sandbox", custom_id: quote.reference, description: "BNW sandbox test only - no fulfillment", amount: { currency_code: "USD", value: quote.value } }],
        payment_source: { paypal: { experience_context: { shipping_preference: "NO_SHIPPING", user_action: "PAY_NOW", return_url: config.returnOrigin + "/tools-for-sale", cancel_url: config.returnOrigin + "/tools-for-sale" } } },
      }, hash("create:" + quote.reference).slice(0, 36));
      if (typeof result.id !== "string" || !ORDER.test(result.id)) throw Error("Invalid sandbox order ID");
      const order = await orders(access, "/" + result.id, "GET");
      assertOrder(order, result.id, quote);
      return { sandbox: true, orderId: result.id, approvalUrl: approvalUrl(result.links, result.id), amount: quote.value, currency: "USD" };
    },
    async capture(id: unknown, quote: Quote) {
      if (typeof id !== "string" || !ORDER.test(id)) throw Error("Invalid sandbox order ID");
      const access = await token();
      const existing = await orders(access, "/" + id, "GET");
      assertOrder(existing, id, quote);
      if (existing.status === "COMPLETED") return paid(existing, id, quote);
      if (existing.status !== "APPROVED") throw Error("Sandbox buyer has not approved the order");
      // Stable request ID across retries. Never trust the approval redirect or capture response alone.
      await orders(access, "/" + id + "/capture", "POST", {}, hash("capture:" + id + ":" + quote.reference).slice(0, 36));
      return paid(await orders(access, "/" + id, "GET"), id, quote);
    },
  };
}

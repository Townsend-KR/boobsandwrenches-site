import { jsonError, readShopJson } from "../../../../shop/request.ts";
import { quoteSandbox, sandboxAuthorizationFailure, sandboxConfig, sandboxPayPal } from "../../../../shop/paypal-sandbox.ts";

import { makeQaCheckout, qaQuote, QaConflict } from "../../../../shop/qa-ledger.ts";

export const maxDuration = 60;

export async function POST(req: Request) {
  // Private, opt-in preview smoke test. Public checkout remains fail-closed.
  const failure = sandboxAuthorizationFailure(process.env, req.headers.get("authorization"));
  if (failure) {
    // Keep browser responses identical. No secrets or request data in logs.
    // Skip logging production probes; missing system env is diagnostically useful.
    if (process.env.VERCEL_ENV !== "production") console.warn("BNW_SANDBOX_AUTH_GATE", failure);
    return jsonError("Not found.", 404);
  }
  let input: unknown;
  try { input = await readShopJson(req); } catch { return jsonError("Invalid sandbox request.", 400); }
  if (!input || typeof input !== "object") return jsonError("Invalid sandbox request.", 400);
  const x = input as Record<string, unknown>;
  // Authenticate and validate local configuration without creating a PayPal order.
  if (x.action === "check") {
    try {
      sandboxConfig(process.env);
      console.info("BNW_SANDBOX_AUTH_GATE", "authorized");
      return Response.json({sandbox: true, status: "READY_FOR_TEST"}, {headers: {"Cache-Control": "no-store"}});
    } catch {
      console.warn("BNW_SANDBOX_AUTH_GATE", "config_incomplete");
      return jsonError("Sandbox configuration incomplete.", 502);
    }
  }
  const qaEnabled = process.env.BNW_ATLAS_QA_ENABLED === "true";
  const qaAction = typeof x.action === "string" && ["qa-create","qa-capture","qa-inspect","qa-cancel","qa-reset"].includes(x.action);
  if (qaAction && !qaEnabled) return jsonError("QA ledger is disabled.",404);
  const quote = qaAction ? qaQuote(x.items,x.runId) : quoteSandbox(x.items, x.runId);
  if (!quote || typeof x.runId !== "string" || typeof x.action !== "string" ||
      !["create","sdk-create","sdk-config","inspect","capture","qa-create","qa-capture","qa-inspect","qa-cancel","qa-reset"].includes(x.action))
    return jsonError("Invalid sandbox cart or action.", 400);
  if (qaEnabled && !qaAction && x.action !== "sdk-config") return jsonError("Use the Atlas QA checkout flow.",409);
  try {
    const config = sandboxConfig(process.env);
    // The SDK client ID is public application identification, not an OAuth token or secret.
    // Import the driver only for an explicitly enabled, owner-authenticated QA request.
    if (qaEnabled) {
      let store;
      try {
        const { atlasQaStore } = await import("../../../../shop/atlas-qa-store.ts");
        store = await atlasQaStore(process.env);
      } catch {
        console.warn("BNW_ATLAS_QA_UNAVAILABLE");
        return jsonError("Atlas QA ledger unavailable. No payment API call made.",503);
      }
      if (x.action === "sdk-config") return Response.json({sandbox:true,clientId:config.clientId,currency:"USD",amount:quote.value,inventoryLedger:true},{headers:{"Cache-Control":"no-store"}});
      const qa=makeQaCheckout(store,sandboxPayPal(config));
      const result=x.action==="qa-create" ? await qa.create(x.items,x.runId,quote)
        : x.action==="qa-capture" ? await qa.capture(x.runId,quote,x.orderId)
        : x.action==="qa-inspect" ? await qa.inspect(x.runId,quote,x.orderId)
        : await qa.release(x.runId,quote,x.orderId,x.action==="qa-reset");
      return Response.json(result,{headers:{"Cache-Control":"no-store"}});
    }
    if (x.action === "sdk-config") return Response.json({sandbox: true, clientId: config.clientId, currency: "USD", amount: quote.value}, {headers: {"Cache-Control":"no-store"}});
    const client = sandboxPayPal(config);
    const result = x.action === "create" ? await client.create(quote)
      : x.action === "sdk-create" ? await client.createForSdk(quote)
      : x.action === "inspect" ? await client.inspect(x.orderId, quote)
      : await client.capture(x.orderId, quote);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof QaConflict) return jsonError(error.message,409);
    // Do not log credentials, tokens, order bodies, or provider error payloads.
    console.error("BNW PayPal sandbox request failed");
    return jsonError("Sandbox request did not complete. Check configuration and PayPal sandbox approval; retry with the same run ID.", 502);
  }
}

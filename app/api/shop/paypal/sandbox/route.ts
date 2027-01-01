import { jsonError, readShopJson } from "../../../../shop/request.ts";
import { quoteSandbox, sandboxAuthorizationFailure, sandboxConfig, sandboxPayPal } from "../../../../shop/paypal-sandbox.ts";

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
  const quote = quoteSandbox(x.items, x.runId);
  if (!quote || typeof x.action !== "string" || !["create","sdk-create","sdk-config","inspect","capture"].includes(x.action)) return jsonError("Invalid sandbox cart or action.", 400);
  try {
    const config = sandboxConfig(process.env);
    // The SDK client ID is public application identification, not an OAuth token or secret.
    if (x.action === "sdk-config") return Response.json({sandbox: true, clientId: config.clientId, currency: "USD", amount: quote.value}, {headers: {"Cache-Control":"no-store"}});
    const client = sandboxPayPal(config);
    const result = x.action === "create" ? await client.create(quote)
      : x.action === "sdk-create" ? await client.createForSdk(quote)
      : x.action === "inspect" ? await client.inspect(x.orderId, quote)
      : await client.capture(x.orderId, quote);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // Do not log credentials, tokens, order bodies, or provider error payloads.
    console.error("BNW PayPal sandbox request failed");
    return jsonError("Sandbox request did not complete. Check configuration and PayPal sandbox approval; retry with the same run ID.", 502);
  }
}

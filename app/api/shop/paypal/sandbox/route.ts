import { jsonError, readShopJson } from "../../../../shop/request.ts";
import { quoteSandbox, sandboxAuthorized, sandboxConfig, sandboxPayPal } from "../../../../shop/paypal-sandbox.ts";

export const maxDuration = 60;

export async function POST(req: Request) {
  // Private, opt-in preview smoke test. Public checkout remains fail-closed.
  if (!sandboxAuthorized(process.env, req.headers.get("authorization"))) return jsonError("Not found.", 404);
  let input: unknown;
  try { input = await readShopJson(req); } catch { return jsonError("Invalid sandbox request.", 400); }
  if (!input || typeof input !== "object") return jsonError("Invalid sandbox request.", 400);
  const x = input as Record<string, unknown>;
  const quote = quoteSandbox(x.items, x.runId);
  if (!quote || (x.action !== "create" && x.action !== "capture")) return jsonError("Invalid sandbox cart or action.", 400);
  try {
    const client = sandboxPayPal(sandboxConfig(process.env));
    const result = x.action === "create" ? await client.create(quote) : await client.capture(x.orderId, quote);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch {
    // Do not log credentials, tokens, order bodies, or provider error payloads.
    console.error("BNW PayPal sandbox request failed");
    return jsonError("Sandbox request did not complete. Check configuration and PayPal sandbox approval; retry with the same run ID.", 502);
  }
}

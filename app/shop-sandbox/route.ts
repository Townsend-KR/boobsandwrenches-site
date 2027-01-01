import { randomBytes } from "node:crypto";
import { sandboxConfig } from "../shop/paypal-sandbox.ts";
import { jsonError } from "../shop/request.ts";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Dedicated, unlinked preview-only testing surface. No analytics, external assets
// or payment SDK are loaded until the owner authenticates to the sandbox endpoint.
const browserCode = String.raw`
(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const form = byId("unlock"), keyInput = byId("owner-key"), notice = byId("notice");
  const controls = byId("methods"), statusBox = byId("result"), retry = byId("retry");
  const inspect = byId("inspect"), reset = byId("reset"), unlockButton = byId("unlock-button");
  const release = byId("release-qa");
  const items = [{ productId: "FLX-004", variant: "standard" }];
  const runId = crypto.randomUUID();
  let key = "", amount = "", orderId = "", chosen = false, captureStarted = false;
  let captureInFlight = false, confirmed = false, attempted = false;
  let ledgerEnabled = false, closed = false;
  byId("run-id").textContent = runId;
  const message = (value, state = "info") => { notice.textContent = value; notice.dataset.state = state; };
  const result = data => {
    statusBox.hidden = false;
    statusBox.textContent = [
      "Status: " + (data.status || "ORDER_CREATED"),
      "Amount: $" + data.amount + " " + data.currency,
      "Order: " + data.orderId,
      ...(data.captureId ? ["Capture: " + data.captureId] : []),
      ...(data.reservationStatus ? ["Atlas QA: " + data.reservationStatus, "Test SKUs: " + (data.reservedSkus || []).join(", ")] : []),
    ].join("\n");
  };
  async function send(action, id) {
    const actionMap = {"sdk-create":"qa-create","capture":"qa-capture","inspect":"qa-inspect"};
    if (ledgerEnabled && actionMap[action]) action = actionMap[action];
    const response = await fetch("/api/shop/paypal/sandbox", {
      method: "POST", credentials: "same-origin", cache: "no-store",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + key },
      body: JSON.stringify({ action, runId, items, ...(id ? { orderId: id } : {}) }),
    });
    if (!response.ok) throw Error("Sandbox request failed (" + response.status + ")");
    const data = await response.json();
    if (data.sandbox !== true || data.currency !== "USD" || typeof data.amount !== "string") throw Error("Unexpected sandbox response");
    if (amount && amount !== data.amount) throw Error("Sandbox amount mismatch");
    if (id && id !== data.orderId) throw Error("Sandbox order mismatch");
    return data;
  }
  function unlockSdk() {
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://www.sandbox.paypal.com/web-sdk/v6/core";
      script.async = true;
      script.onload = resolve;
      script.onerror = () => reject(Error("PayPal SDK failed to load"));
      document.head.appendChild(script);
    });
  }
  function finished(text, state) {
    controls.hidden = true;
    reset.hidden = false;
    inspect.hidden = !orderId || captureInFlight;
    retry.hidden = !orderId || !captureStarted || captureInFlight || closed;
    release.hidden = !ledgerEnabled || !orderId || captureInFlight || closed || (captureStarted && !confirmed);
    release.textContent = confirmed ? "Return SKU to QA test pool" : "Release cancelled QA reservation";
    message(text, state);
  }
  async function capture(id) {
    if (!orderId || id !== orderId || captureInFlight || closed) throw Error("No matching active order");
    captureStarted = true;
    captureInFlight = true;
    retry.hidden = true;
    inspect.hidden = true;
    message("Checking the final payment with the sandbox server...");
    try {
      const data = await send("capture", id);
      if (data.status !== "COMPLETED" || !data.captureId) throw Error("Capture not completed");
      confirmed = true;
      result(data);
      return data;
    } catch {
      message("Capture not verified. Check the same order or retry capture; do not start another payment yet.", "error");
      throw Error("Capture not verified");
    } finally {
      captureInFlight = false;
      if (confirmed) finished("Sandbox payment completed. No real money or inventory changed.", "success");
      else finished("Capture not verified. Check the same order or retry capture.", "error");
    }
  }
  async function createOrder() {
    if (attempted && orderId) throw Error("This test already has an order");
    attempted = true;
    const data = await send("sdk-create");
    if (typeof data.orderId !== "string" || !/^[A-Z0-9]{10,32}$/.test(data.orderId)) throw Error("Invalid order ID");
    orderId = data.orderId;
    if (data.reservationStatus) result(data);
    inspect.hidden = false;
    return { orderId };
  }
  const callbacks = {
    onApprove: async data => {
      if (data.orderId !== orderId || !orderId) throw Error("Order mismatch");
      await capture(data.orderId);
    },
    onComplete: () => {
      if (confirmed) finished("Sandbox payment completed. No real money or inventory changed.", "success");
    },
    onCancel: () => {
      if (!captureStarted) finished("Checkout cancelled. Inspect the sandbox order to verify its status.", "info");
    },
    onError: () => {
      if (!captureInFlight && !confirmed) finished(captureStarted
        ? "Capture not verified. Inspect or retry the same order."
        : "PayPal checkout reported an error. Inspect the order before starting another test.", "error");
    },
    onWarn: () => { if (!captureStarted) message("PayPal reports a recoverable checkout warning. Follow the instructions in its form.", "info"); },
  };
  async function mount(sdk, type, eligible) {
    if (!eligible.isEligible(type)) return;
    const isCard = type === "card";
    const session = isCard
      ? await sdk.createPayPalGuestOneTimePaymentSession(callbacks)
      : await sdk.createPayPalOneTimePaymentSession(callbacks);
    const button = document.createElement(isCard ? "paypal-basic-card-button" : "paypal-button");
    if (isCard) {
      const wrapper = document.createElement("paypal-basic-card-container");
      wrapper.appendChild(button);
      controls.appendChild(wrapper);
    } else controls.appendChild(button);
    button.addEventListener("click", async () => {
      if (chosen) return;
      chosen = true;
      message("Opening PayPal sandbox checkout...");
      try {
        // Pass the creation promise directly to preserve browser user activation.
        // Use a modal for this memory-only test; no redirect/session storage for the owner key.
        await session.start({ presentationMode: isCard ? "auto" : "modal" }, createOrder());
      } catch {
        if (!confirmed && !captureInFlight) {
          if (!orderId) { chosen = false; controls.hidden = false; reset.hidden = true; message("Order creation not verified. Retry the same button and session.", "error"); }
          else callbacks.onError();
        }
      }
    });
  }
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (unlockButton.disabled) return;
    key = keyInput.value.trim();
    keyInput.value = "";
    if (!key) { message("Enter the existing sandbox test key.", "error"); return; }
    unlockButton.disabled = true;
    message("Authorizing the preview test...");
    try {
      const data = await send("sdk-config");
      if (typeof data.clientId !== "string" || !data.clientId) throw Error("Missing SDK client ID");
      amount = data.amount;
      ledgerEnabled = data.inventoryLedger === true;
      byId("ledger-mode").textContent = ledgerEnabled ? "Atlas QA reservations active — simulated stock only." : "Payment-only sandbox — Atlas reservations not enabled.";
      byId("amount").textContent = "$" + amount + " USD";
      form.hidden = true;
      await unlockSdk();
      const sdk = await window.paypal.createInstance({
        clientId: data.clientId,
        components: ["paypal-payments", "paypal-guest-payments"],
        pageType: "checkout",
      });
      const eligible = await sdk.findEligibleMethods({ currencyCode: "USD", countryCode: "US", amount });
      byId("eligibility").textContent = "PayPal: " + (eligible.isEligible("paypal") ? "available" : "not eligible")
        + " | Guest card: " + (eligible.isEligible("card") ? "available" : "not eligible");
      await mount(sdk, "paypal", eligible);
      await mount(sdk, "card", eligible);
      controls.hidden = false;
      if (!controls.children.length) finished("No methods are eligible in this sandbox context. Check PayPal merchant settings.", "error");
      else message("Select a payment method. Use sandbox credentials or a PayPal-generated test card only.");
    } catch (error) {
      key = "";
      if (!form.hidden) {
        unlockButton.disabled = false;
        message(error.message === "Sandbox request failed (404)" ? "Preview authorization denied. Check the existing sandbox test key." : error.message === "Sandbox request failed (503)" ? "Atlas QA ledger unavailable. No payment started." : "Unable to authorize the sandbox endpoint.", "error");
      } else finished("PayPal SDK or eligibility could not initialize. Reload and check browser or merchant settings.", "error");
    }
  });
  inspect.addEventListener("click", async () => {
    if (!orderId || captureInFlight) return;
    inspect.disabled = true;
    try {
      const data = await send("inspect", orderId);
      result(data);
      if (data.reservationStatus === "cancelled" || data.reservationStatus === "qa_reset") { closed = true; finished("QA reservation closed. Real inventory unchanged.", "success"); }
      else if (data.status === "COMPLETED" && data.captureId) {
        confirmed = true;
        finished("Sandbox payment completed and verified.", "success");
      } else message("Authoritative PayPal order status: " + data.status, "info");
    } catch { message("Unable to verify the sandbox order status.", "error"); }
    finally { inspect.disabled = false; }
  });
  retry.addEventListener("click", () => {
    if (captureStarted && orderId && !captureInFlight) void capture(orderId).catch(() => {});
  });
  release.addEventListener("click", async () => {
    if (!ledgerEnabled || closed || !orderId || captureInFlight || (captureStarted && !confirmed)) return;
    if (!window.confirm(confirmed ? "Return only this simulated SKU to the QA test pool? This is not a refund." : "Release the QA reservation if PayPal confirms it is not captured?")) return;
    release.disabled = true;
    try {
      const data = await send(confirmed ? "qa-reset" : "qa-cancel", orderId);
      if (data.reservationStatus !== "qa_reset" && data.reservationStatus !== "cancelled") throw Error("Release not verified");
      closed = true; result(data);
      finished("QA stock released. No real inventory was changed.", "success");
    } catch { message("QA stock still reserved. Inspect the existing order before releasing.", "error"); }
    finally { release.disabled = false; }
  });
  reset.addEventListener("click", () => {
    if (ledgerEnabled && orderId && !closed) { message("Release or reconcile the current QA reservation before a new test.", "error"); return; }
    if (!captureInFlight && (!captureStarted || confirmed)) window.location.reload();
    else message("Resolve the existing capture before starting a fresh test.", "error");
  });
})();
`;

export async function GET() {
  if (process.env.VERCEL_ENV !== "preview" || process.env.PAYPAL_SANDBOX_ENABLED !== "true" ||
      (process.env.PAYPAL_SANDBOX_TEST_KEY?.length ?? 0) < 32) return jsonError("Not found.", 404);
  try { sandboxConfig(process.env); } catch { return jsonError("Not found.", 404); }
  const nonce = randomBytes(24).toString("base64");
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>Checkout QA | Boobs &amp; Wrenches</title>
<style nonce="${nonce}">
:root{color-scheme:dark}*{box-sizing:border-box}body{margin:0;background:#050607;color:#eee;font:16px/1.55 system-ui,sans-serif}main{width:min(92%,640px);margin:48px auto}h1{font:700 clamp(28px,5vw,44px)/1.2 Georgia,serif;color:#e0c26b;margin:8px 0 14px}h2{font-size:19px}a{color:#e0c26b}section{border:1px solid #68522b;border-radius:16px;padding:24px;margin:20px 0;background:#171315}label{display:block;font-weight:600;margin:12px 0 6px}input,button{font:inherit}input{display:block;width:100%;padding:12px;border:1px solid #727272;border-radius:8px;background:#090a0c;color:white}button{background:#fff;color:#151515;border:0;border-radius:999px;padding:12px 20px;font-weight:700;cursor:pointer;min-height:44px}button:disabled{opacity:.55;cursor:not-allowed}button:focus-visible,input:focus-visible,a:focus-visible{outline:3px solid #e0c26b;outline-offset:3px}.kicker{color:#e0c26b;font-size:13px;letter-spacing:.14em;font-weight:700}.muted{color:#b9b9c1}.amount{font-size:32px;font-weight:750;font-variant-numeric:tabular-nums}#methods{display:grid;gap:12px;background:#fff;color:#111;padding:16px;border-radius:12px}#methods>*{width:100%;display:block}#notice{padding:14px;border-radius:8px;background:#26231d;border:1px solid #68522b}#notice[data-state=error]{background:#32171b;border-color:#b95b5e}#notice[data-state=success]{background:#102d20;border-color:#4a9b6c}pre{font:14px/1.7 ui-monospace,monospace;overflow-wrap:anywhere;white-space:pre-wrap;background:#090a0c;padding:12px;border-radius:8px}.actions{display:flex;gap:10px;flex-wrap:wrap;margin-top:14px}[hidden]{display:none!important}
</style></head><body><main>
<a href="/tools-for-sale">← Tools for sale</a>
<p class="kicker">BOOBS &amp; WRENCHES / PRIVATE QA</p>
<h1>Sandbox checkout</h1>
<p>Test payments only. No real charges, orders for fulfillment, or changes to inventory.</p>
<section aria-label="Test order">
<h2>FLEX radio · FLX-004</h2><div class="amount" id="amount">Price verified after unlock</div>
<p class="muted">One fixed catalog configuration. Shipping and tax are not included in this QA test.</p>
<form id="unlock" method="post">
<label for="owner-key">Existing sandbox test key</label>
<input id="owner-key" type="password" autocomplete="off" required>
<p><button id="unlock-button" type="submit">Unlock test checkout</button></p>
</form>
<p id="eligibility" class="muted"></p>
<p id="ledger-mode" class="muted"></p>
<p class="muted">Test run: <span id="run-id"></span></p>
<div id="methods" hidden aria-label="Eligible PayPal payment methods"></div>
</section>
<p id="notice" role="status" aria-live="polite">Enter your sandbox test key to begin.</p>
<pre id="result" hidden aria-live="polite"></pre>
<div class="actions"><button id="inspect" hidden>Inspect order status</button><button id="retry" hidden>Retry same capture</button><button id="release-qa" hidden>Release QA reservation</button><button id="reset" hidden>Start a new test</button></div>
<noscript>JavaScript is required to run the sandbox test.</noscript>
</main><script nonce="${nonce}">${browserCode}</script></body></html>`;
  return new Response(html, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "private, no-store",
    "X-Robots-Tag": "noindex, nofollow",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'; script-src 'nonce-" + nonce + "' 'strict-dynamic' https://www.sandbox.paypal.com https://*.paypalobjects.com; style-src 'unsafe-inline' https://*.paypal.com https://*.paypalobjects.com; connect-src 'self' https://*.paypal.com https://*.paypalobjects.com; frame-src https://*.paypal.com https://*.paypalobjects.com; img-src 'self' data: https://*.paypal.com https://*.paypalobjects.com; font-src https://*.paypal.com https://*.paypalobjects.com;",
  }});
}

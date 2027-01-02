# WAM storefront: checkout and offers release gate (draft)

## Customer flow

- Fixed USD asking prices are copied from master inventory version 1; the 25 physical unit identifiers are grouped into 20 catalog product types. All QA flags are pending. Prices are drafts until the seller verifies condition, package contents, photos, barcode, compatibility, and price.
- FLEX bare-tool bundles are a draft sum of the tool and the separately inventoried $70 battery/charger starter kit. The three starter-kit SKUs are shared inventory, not three kits per product. Factory kits remain intact. Do not invent unverified accessories for other brands.
- Buy now opens the cart; Add to cart adds the exact selected configuration. Room for the cart, pickup/shipping ZIP and merchandise subtotal is separate from shipping/tax. The cart cannot hold the same physical SKU twice within a browser session; this is not a global reservation.
- The normal retail-price transaction should proceed directly to PayPal-managed checkout. No email invoice requests for fixed-price purchases.
- The Make an offer modal preselects product and configuration and accepts a proposed amount, buyer email, city/state, ZIP and local pickup or shipping. No full mailing address or payment information is needed yet. User-facing disclaimer: open to reasonable bids.

## Offer review backend (not active)

POST /api/shop/offers validates structured fields, excludes price tampering and invalid configurations, caps the JSON request, enforces same-origin JSON, includes a honeypot, and intentionally returns 503 while delivery and database are unavailable. It never claims a notification was sent. POST /api/shop/checkout likewise checks the canonical cart and returns 503. Do not enable either endpoint in production until the following are implemented and tested.

1. Use the separate commerce database, not unrelated personal/forensic data. Persist offers as private records: opaque offer ID, product ID, variant, offered integer cents, buyer email, delivery method/location, createdAt, status pending, review metadata. Use durable idempotency plus distributed rate limiting by verified IP/account/email and validated CAPTCHA; do not use an in-memory limiter in a serverless deployment. Optional minimum bid or auto-refusal is owner-controlled and private; all acceptance requires seller review.
2. Deliver a plain-text or correctly escaped email notification to a fixed server-side OFFER_REVIEW_MAILBOX through a verified domain sender. Do not set recipient from user input. No public email links, secrets, buyer info or private thresholds in Git, client bundles, or logs. Use a durable outbox with retry and duplicate notification control. Confirm mail delivery independently.
3. The owner signs in with MFA to a private review page. Email notification links only to the authenticated review page; no GET approve/deny and no action token in the email that independently grants admin authority. Approve/deny with authenticated, CSRF-protected POST and single atomic pending-to-approved/denied change. Do not allow duplicate approvals or extend the deadline by replay. Denial may send a neutral notice; no payment link.
4. On approval, reserve the exact physical SKU(s) atomically across cart, standalone kit, bundle and any marketplace sales. Check listing still available and calculate shipping/tax prior to payment. Set approvedAt and expiresAt = approvedAt + 24 hours. The pure review transition and deadline boundary are tested, but the database persistence and approval UI are not implemented. A buyer receives a short-lived, private redemption URL; it must verify the approval and reservation and create or retrieve an idempotent PayPal order tied to the exact reservation. The link must not be a reusable publicly posted payment link.
5. At expiry, close redemption and disallow capture under the DB reservation gate. Reconcile the PayPal order and capture status before releasing stock; handle a concurrent settlement or unknown capture outcome safely. An expiry timestamp alone does not prove a payment was not captured. https://developer.paypal.com/api/orders/v2/
6. Verify webhook signatures from the raw body, deduplicate events, and retrieve authoritative payment and order state; validate paid status, amount, currency, order ID and merchant/payee identifier before fulfilling. Never trust a screenshot, a buyer return URL, or an email claim. A completed order is sold; remove other marketplace listings and record transaction IDs.
7. Keep separate public product data and private inventory/orders/offers. Store buyer data with limited access and controlled retention. Do not collect/store card numbers, CVV, payment screenshots or full addresses in offer messages.

## Launch prerequisites

- Commercial-use hosting. Vercel Pro was verified active; no further billing or DNS changes are needed for the preview. https://vercel.com/legal/terms
- Patch Next.js and matching @next/mdx / eslint-config-next, update lockfile together and build/test. Next.js and matching packages have been upgraded to 16.5.3. Recheck current security releases and audit dependencies. https://nextjs.org/blog/december-2026-security-release
- Require MFA, scoped server-only secrets, least privilege, reviewed changes, security headers and script policy. Baseline CSP is intentionally limited; it is not a full XSS mitigation or PCI assessment.
- Verify mobile layout, accessibility, HTTPS/headers, actual product photos and exact SKUs. Review prices, sales tax and shipping (including lithium battery rules), return/refund and privacy policy.
- Complete the secure database-backed reservation service, authenticated admin screen, email delivery and anti-spam protection. Configure the dedicated review mailbox in server environment, not in public source.
- Test PayPal sandbox: create an order, buyer approval, capture, declined or canceled payment, expiry, webhook signature/replay, idempotent retries, conflicting bundles, refund, duplicate requests, partial failure and cross-channel stock reconciliation. https://developer.paypal.com/api/orders/v2/
- Confirm PCI validation requirements with PayPal. https://www.pcisecuritystandards.org/faqs/1588/
- Enable production only after these gates pass. No public checkout or actual offer submission in this preview. The private sandbox endpoint does not reserve stock or fulfill orders.

`node --experimental-strip-types --test tests/shop-preview.test.mjs` tests catalog invariants, SKU conflicts, offer validation and the 24-hour decision rule.


## PayPal sandbox smoke test (private, no real money)

The server adapter has a hard-coded sandbox host and uses OAuth client credentials, Orders v2, canonical integer-cent cart totals, stable request identifiers, and an authoritative read before capture and after completion. The private POST endpoint is /api/shop/paypal/sandbox. It returns 404 unless the Vercel environment is Preview, the opt-in flag is true, and the request has the exact owner bearer token. It cannot call the live PayPal API. It does not change Atlas stock, collect shipping addresses, or create an actual customer order.

Configure the following sensitive server environment variables in the Vercel project, scoped to the feature branch's Preview environment (never Production or NEXT_PUBLIC_*):
- PAYPAL_SANDBOX_CLIENT_ID — sandbox app client ID
- PAYPAL_SANDBOX_CLIENT_SECRET — matching sandbox app secret
- PAYPAL_SANDBOX_TEST_KEY — independent random value of at least 32 characters; generate with openssl rand -hex 32
- PAYPAL_SANDBOX_ENABLED — true only while performing the private test

Vercel's built-in VERCEL_ENV and VERCEL_URL must be available. Redeploy the preview after configuring the variables. Keep Preview Deployment Protection enabled. Use an authenticated request path; do not disable protection to run the smoke test.

From an authorized test client, POST application/json with Origin matching the preview origin and Authorization: Bearer [owner test key]. Generate one UUID per test run and retain it for retries. Never paste secrets into source, chat, command output, or public browser code.

Create body example (test only):
    {"action":"create","runId":"7ab942f0-d27f-46af-9701-a16b73ceb9bb","items":[{"productId":"FLX-004","variant":"standard"}]}

Use the returned sandbox approvalUrl in a browser signed into a PayPal sandbox buyer account, not a real buyer account. Following approval, send the same runId and exact cart using action "capture" plus the orderId returned by create. The response must report sandbox:true, status:COMPLETED, currency:USD, and amount:110.00. Repeat capture with the same ID/cart to verify the same capture rather than a second capture. Do not use this test endpoint for customers. Disable PAYPAL_SANDBOX_ENABLED after testing.

Mock regression tests run with node --test tests/shop-preview.test.mjs tests/paypal-sandbox.test.mjs. A passing mocked test does not prove real sandbox connectivity, shipping, tax, guest card access, PCI compliance, fraud protection, or production inventory reservation. Those remain release blockers.

PayPal reference: https://developer.paypal.com/api/rest/authentication and https://developer.paypal.com/api/orders/v2/.

## PayPal v6 checkout QA page (private preview only)

The earlier redirect-based sandbox test returned a completed USD 110.00 capture and a repeat capture returned the same capture ID. The private, unlinked /shop-sandbox route now provides a dedicated PayPal v6 test surface. It renders only on a configured, explicitly enabled preview; it returns 404 in production. Vercel deployment protection must remain enabled. It asks the owner for the existing sandbox test key in a password field and keeps the key only in memory for this page. The SDK is loaded from the sandbox host only after the server validates the key. No new env variables, keys, SDK npm dependency, or payment credentials in source are required.

1. Visit /shop-sandbox on the most recent protected feature preview and unlock with PAYPAL_SANDBOX_TEST_KEY. Confirm a canonical USD 110.00 quote and the method eligibility readout.
2. Select PayPal or Guest card if eligible. Use only a sandbox buyer account or generated test card. The card form is provided by PayPal, never by BNW. SDK order creation omits a preselected payment source, uses a distinct stable idempotency key, and validates the provider order reference and quote.
3. The SDK approval callback captures through the guarded server endpoint. Success is only displayed after an authoritative COMPLETED capture. Inspect order status is read-only; Retry same capture reuses the same order and run. Test cancellation, a successful guest payment, repeated capture, and capture failure. Verify corresponding transactions in the sandbox merchant account.
4. Start a new test reloads the page and requires the key again. For unknown capture results, inspect/retry the same order first. This is intentionally an owner-only, single-order-per-page test; it does not persist session state across refresh/navigation. The production customer checkout continues returning 503.
5. Confirm SDK CSP compatibility and wallet/card eligibility in the real protected preview. Disable the sandbox opt-in after QA. No stock updates, shipping, tax, refunds, live checkout, or orders for fulfillment are implemented by this page.

Official SDK references: https://developer.paypal.com/sdk/js/set-up/ and https://developer.paypal.com/sdk/js/reference/ . All tests: `node --test tests/*.test.mjs`.

Remaining work: build the durable reservation, settlement and refund/reconciliation service against the actual Atlas inventory schema, complete shipping/tax and webhook/authenticated offer review, then connect the retail cart to a verified production payment flow. Do not reuse the private test key gate for public customers.

## Durable Atlas QA reservation and reconciliation (isolated, opt-in)

The verified Atlas inventory schema has 25 physical SKUs, all currently `pricing.checkoutApproved=false`. The QA flow reads only unit identity, status, quantity and draft USD price from `bnw_commerce_sandbox.inventory`. It deliberately does NOT change inventory status, sale fields, pricing, QA flags, or Retool data. QA reservations use the separate `checkout_reservations_qa` collection, with unique MongoDB `_id` documents for a reservation, each physical SKU lock, each PayPal order claim, and each capture claim. No broad IP allowlist, new database, or custom index is needed. A MongoDB transaction creates all SKU locks and the reservation together; conflicts are retried or rejected before PayPal order creation. Closed records preserve audit history; there is no automatic TTL release of unresolved payments.

The provider custom_id namespace is distinct for Atlas QA, so the prior payment-only endpoint cannot capture a QA order. A lost provider response leaves the stock held; a repeat of the same reservation/quote/order reconciles the authoritative PayPal response. Completed test SKUs remain locked until an explicit owner-only QA reset; unpaid cancellation is permitted only before capture begins and after checking the order state. Reset is **not a refund** or real inventory restock. Shipping and tax remain unimplemented. Production sale release must additionally enforce seller media/listing/checkout approval, stock state across other channels, actual fulfillment and refunds.

### Codespaces verification (no new networking cost)
- Use existing allowlisted Codespaces IP and the existing secret `MONGODB_URI`; never print or commit the URI.
- `node scripts/check-atlas-qa.mjs` is read-only and verifies connectivity/collection existence.
- If the owner explicitly approves provisioning the empty collection: `node scripts/check-atlas-qa.mjs --provision`.
- `node scripts/check-atlas-qa.mjs --exercise` explicitly runs a real Atlas concurrent-transaction and reconciliation test with a simulated PayPal adapter; it preserves closed QA audit records, releases its own test stock, and compares the real inventory row before/after. No PayPal calls or actual sales. If interrupted, inspect the printed QA run IDs before retrying.
- Test locally: `node --test tests/*.test.mjs`. The in-memory transaction test double is not a substitute for the real Atlas test.

### Vercel integration
The existing protected sandbox page remains in payment-only mode by default. Only enable `BNW_ATLAS_QA_ENABLED=true` in the feature branch's **Preview** environment, along with the sensitive server-only `MONGODB_URI`, once the Vercel-to-Atlas secure network route has been approved and provisioned. Do not allow 0.0.0.0/0; the Atlas project currently allows only Codespaces. Vercel's Static IPs add-on is an extra-cost option, not a prerequisite for a Codespaces QA test. The Atlas store pins the identified cluster and TLS, reuses a warm MongoClient with a bounded three-connection pool suitable for owner-only QA and checks that the pre-provisioned ledger exists. Monitor Atlas connection utilization and errors before increasing concurrency. Confirm guest checkout and Atlas QA reconciliation together after network configuration. The normal storefront checkout remains disabled.

### Fixie SOCKS5 route (Preview QA only)
The existing protected QA adapter requires an authenticated Fixie SOCKS route in Vercel Preview, with no direct connection fallback. Add the provider's currently assigned static IPv4 addresses individually as /32 entries to the Boobs and Wrenches Atlas project, leaving Codespaces access intact. Store the rotated credential as a sensitive, branch-scoped Preview environment variable named `FIXIE_SOCKS_HOST` (bare `fixie:TOKEN@HOST.usefixie.com:1080` authority or socks5 scheme; no shell command). Do not use an unreviewed marketplace integration or put this value in the MongoDB URI, client code or Git. The driver uses the pinned TLS Atlas cluster and the existing bounded client pool; the added `socks` runtime dependency supplies native SOCKS5 support. Codespaces still runs direct under its existing restricted IP. Keep `BNW_ATLAS_QA_ENABLED=false` until the new Preview build and env settings are ready for the owner-only integrated test. Then enable only in Preview, redeploy, unlock the protected sandbox and confirm the SDK configuration succeeds (which checks the pre-provisioned Atlas ledger); then run one controlled guest-checkout reservation/capture/replay test. Verify quota consumption and Atlas connections/errors before any production plan: a replica set uses monitoring sockets in addition to operation sockets. The free plan is for QA, not a confirmed production capacity. No live checkout, fulfillment or inventory mutations are activated.

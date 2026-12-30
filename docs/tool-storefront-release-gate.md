# WAM storefront: checkout and offers release gate (draft)

## Customer flow

- Fixed USD asking prices are copied from master inventory version 1; the 25 physical unit identifiers are grouped into 20 catalog product types. All QA flags are pending. Prices are drafts until the seller verifies condition, package contents, photos, barcode, compatibility, and price.
- FLEX bare-tool bundles are a draft sum of the tool and the separately inventoried $70 battery/charger starter kit. The three starter-kit SKUs are shared inventory, not three kits per product. Factory kits remain intact. Do not invent unverified accessories for other brands.
- Buy now opens the cart; Add to cart adds the exact selected configuration. Room for the cart, pickup/shipping ZIP and merchandise subtotal is separate from shipping/tax. The cart cannot hold the same physical SKU twice within a browser session; this is not a global reservation.
- The normal retail-price transaction should proceed directly to Square-managed hosted checkout. No email invoice requests for fixed-price purchases. PayPal may be a fallback.
- The Make an offer modal preselects product and configuration and accepts a proposed amount, buyer email, city/state, ZIP and local pickup or shipping. No full mailing address or payment information is needed yet. User-facing disclaimer: open to reasonable bids.

## Offer review backend (not active)

POST /api/shop/offers validates structured fields, excludes price tampering and invalid configurations, caps the JSON request, enforces same-origin JSON, includes a honeypot, and intentionally returns 503 while delivery and database are unavailable. It never claims a notification was sent. POST /api/shop/checkout likewise checks the canonical cart and returns 503. Do not enable either endpoint in production until the following are implemented and tested.

1. Use the separate commerce database, not unrelated personal/forensic data. Persist offers as private records: opaque offer ID, product ID, variant, offered integer cents, buyer email, delivery method/location, createdAt, status pending, review metadata. Use durable idempotency plus distributed rate limiting by verified IP/account/email and validated CAPTCHA; do not use an in-memory limiter in a serverless deployment. Optional minimum bid or auto-refusal is owner-controlled and private; all acceptance requires seller review.
2. Deliver a plain-text or correctly escaped email notification to a fixed server-side OFFER_REVIEW_MAILBOX through a verified domain sender. Do not set recipient from user input. No public email links, secrets, buyer info or private thresholds in Git, client bundles, or logs. Use a durable outbox with retry and duplicate notification control. Confirm mail delivery independently.
3. The owner signs in with MFA to a private review page. Email notification links only to the authenticated review page; no GET approve/deny and no action token in the email that independently grants admin authority. Approve/deny with authenticated, CSRF-protected POST and single atomic pending-to-approved/denied change. Do not allow duplicate approvals or extend the deadline by replay. Denial may send a neutral notice; no payment link.
4. On approval, reserve the exact physical SKU(s) atomically across cart, standalone kit, bundle and any marketplace sales. Check listing still available and calculate shipping/tax prior to payment. Set approvedAt and expiresAt = approvedAt + 24 hours. The pure review transition and deadline boundary are tested, but the database persistence and approval UI are not implemented. A buyer receives a short-lived, private redemption URL; it must verify the approval and reservation and create or retrieve an idempotent Square-hosted checkout link. The link must not be a reusable publicly posted payment link.
5. At expiry, close redemption and cancel outstanding provider checkout links. Reconcile the Square order/payment and confirm it is canceled/unpaid before releasing inventory; handle a concurrent settlement or failed cancellation safely. An expiry timestamp alone does not cancel a Square payment link. https://developer.squareup.com/reference/square/checkout-api/delete-payment-link
6. Verify webhook signatures from the raw body, deduplicate events, and retrieve authoritative payment and order state; validate paid status, amount, currency, order ID and merchant location before fulfilling. Never trust a screenshot, a buyer return URL, or an email claim. A completed order is sold; remove other marketplace listings and record transaction IDs.
7. Keep separate public product data and private inventory/orders/offers. Store buyer data with limited access and controlled retention. Do not collect/store card numbers, CVV, payment screenshots or full addresses in offer messages.

## Launch prerequisites

- Commercial-use hosting. Current Vercel Hobby team is unsuitable for commercial operations; no paid plan or DNS change is authorized by this PR. https://vercel.com/legal/terms
- Patch Next.js and matching @next/mdx / eslint-config-next, update lockfile together and build/test. Current Next.js 16.2.12 predates the December 2026 security release (16.5.2 Active LTS). Recheck current security releases and audit dependencies. https://nextjs.org/blog/december-2026-security-release
- Require MFA, scoped server-only secrets, least privilege, reviewed changes, security headers and script policy. Baseline CSP is intentionally limited; it is not a full XSS mitigation or PCI assessment.
- Verify mobile layout, accessibility, HTTPS/headers, actual product photos and exact SKUs. Review prices, sales tax and shipping (including lithium battery rules), return/refund and privacy policy.
- Complete the secure database-backed reservation service, authenticated admin screen, email delivery and anti-spam protection. Configure the dedicated review mailbox in server environment, not in public source.
- Test Square sandbox: create payment link, successful and declined payment, expiry/cancellation, webhook signature/replay, idempotent retries, conflicting bundles, refund, duplicate requests, partial failure and cross-channel stock reconciliation. https://developer.squareup.com/reference/square/checkout-api/create-payment-link
- Confirm PCI validation requirements with Square. https://www.pcisecuritystandards.org/faqs/1588/
- Enable production only after these gates pass. No checkout or actual offer submission in this preview.

`node --experimental-strip-types --test tests/shop-preview.test.mjs` tests catalog invariants, SKU conflicts, offer validation and the 24-hour decision rule.

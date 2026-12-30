# Tool storefront release gate

## Phase 1: Square-hosted payments

This draft introduces the Biscuit Bailout banner and an inquiry-based catalog. It does **not** take payments, receive cardholder data, authenticate buyers, reserve stock automatically, or store order data. PayPal Business may remain a secondary option if the owner elects to offer it.

1. Confirm exact SKU, condition, included items, shipping or pickup, tax treatment, and final price with the buyer. Review the three existing listing prices against the master inventory before publication.
2. Mark the unique SKU **reserved** in the private inventory and take down or reserve competing marketplace listings. Record expiry and buyer contact privately.
3. Create and send a Square-hosted invoice for that exact order. Do not use a reusable public payment link for a single-quantity item without inventory enforcement. No card numbers, CVVs or card pictures in email, Git, database, spreadsheets, or logs.
4. Confirm payment status, amount, currency, and order identity in the authenticated Square Dashboard. Do not trust payment screenshots, confirmation emails alone, or a browser redirect.
5. Mark paid/sold and reconcile provider transaction ID; fulfill only after verification. Cancel unpaid invoices before releasing expired holds. Keep customer information private.

## Launch prerequisites (not completed in this draft)

- Commercial-use hosting: current Vercel Hobby team is not suitable for commercial operations. Confirm Pro or an alternative permitted host before release; no paid plan or DNS change is authorized by this PR. https://vercel.com/legal/terms
- Patch Next.js and matching @next/mdx / eslint-config-next, update lockfile together and build/test. Current Next.js 16.2.12 predates the December 2026 security release (16.5.2 Active LTS). Check for newer security releases and audit resolved dependencies.
  https://nextjs.org/blog/december-2026-security-release
- Require MFA, unique accounts, least privilege and reviewed PRs for GitHub, Vercel and Square. Protect any future secrets; do not put them in NEXT_PUBLIC_ variables.
- Verify HTTPS, response headers, routing, responsive layout, images, no unexpected network requests, and an effective script-src strategy (nonce/hash or compatible provider controls) before payment integration. Baseline CSP is deliberately limited; it does not constitute full XSS mitigation or a PCI compliance attestation.
- Confirm payment account eligibility, refunds/returns, shipping terms and applicable tax obligations. Confirm PCI validation requirements with Square. https://www.pcisecuritystandards.org/faqs/1588/
- Confirm invoice checkout with a Square sandbox/test flow, payment failure, duplicate delivery, refund and reconciliation before real orders.
- Never claim inventory or payment status is synchronized until tested.

## Phase 2: automated Square Checkout

Square Checkout API creates a provider-hosted page. https://developer.squareup.com/reference/square/checkout-api/create-payment-link

Use server-side authoritative integer-cent prices, atomic single-unit reservations with expiry, idempotency, rate limiting, and private order records. Generate checkout links only for reserved order IDs. Validate provider link destinations and keep tokens in server-side secrets. Verify signed webhook raw bodies, deduplicate events, and fetch authoritative payment/order data before fulfilling. Match amount, currency, order and location identifiers; handle failures, refunds and stale links safely. Reconcile cross-platform inventory and never accept cardholder data directly.

Publish no customer addresses or source receipts on the website or in the repository.

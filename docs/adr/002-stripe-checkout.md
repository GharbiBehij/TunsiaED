# 002 — Payments through Stripe Checkout, fulfilled only by a signed webhook

Status: Proposed
Date: 2026-12-22
Supersedes: none

> Only the human sets `Status: Accepted`.

## Context
Audit findings #1, #4, #7–#11 and #27: purchases could be completed by the client, the Paymee webhook signature didn't cover the order or amount and was processed fire-and-forget, fulfillment wasn't atomic, and subscriptions never activated. The owner decided to move from Paymee to Stripe, in test mode first.

## Options considered
| Option | Pros | Cons |
|---|---|---|
| Stripe Payment Intents + own card form | Full UI control | PCI scope, more client code |
| **Stripe Checkout (hosted) + webhook** | No card data touches us; one redirect; Stripe retries webhooks for days | The redirect leaves the site |
| Multi-document Firestore transaction for fulfillment | Strict atomicity | Every DAO would need a transaction handle |

## Decision
- `POST /payment/checkout {paymentId}` creates a Checkout Session for a **pending payment the caller owns**. The amount comes from the stored payment, which only server flows create (`initiatePurchase`, `checkoutCart`).
- `POST /payment/stripe/webhook` is mounted **before** `express.json()` (`constructEvent` needs the raw body) and **before** the rate limiters. It has no auth: the signature is the authentication.
- Fulfillment (`fulfillPayment`) runs only for a verified `checkout.session.completed` / `async_payment_succeeded` with `payment_status: paid`, and only if the amount (minor units), currency and `client_reference_id` match the payment. A mismatch marks the payment `failed`.
- Atomicity comes from idempotence instead of a transaction. The transaction id is `txn_<paymentId>` and the enrollment id is `<userId>_<courseId>`; both are written with `create()`, which returns the existing doc if there is one. Cart removal is idempotent, and the payment is marked `completed` **last**. If any step fails, the webhook answers 500, the payment stays `pending`, and Stripe's retry completes it.
- Subscriptions: fulfillment sets `hasActiveSubscription`, `activePlanId` and `subscriptionExpiresAt` (30 days for `month`, 365 for `year`).
- The Paymee code (service, adapter, routes) and the old unsigned Stripe service are deleted.

## Changes to the source of truth
- `docs/architecture/snapshot.md` §1: Paymee removed; Stripe (test mode) is the gateway. §6: the webhook is mounted before body parsing and rate limiting.

## Consequences
- **Currency:** `STRIPE_CURRENCY` (default `usd`). Prices are stored as plain numbers. Before going live, confirm Stripe supports a Tunisia-based account and TND, or decide on a charge currency and a price conversion.
- **Subscription expiry:** nothing yet turns `hasActiveSubscription` off when `subscriptionExpiresAt` passes (see the system overview).
- **Recovery:** only delivered events fulfill. A reconciliation job (list paid sessions, fulfill the missing ones) is still to do.

## Test impact
`bff/test/payment/stripe.test.js`: starting checkout (owner and pending only), signed fulfillment, bad signature, duplicate deliveries, amount mismatch, retry after a mid-way failure, bundles, subscriptions, expired sessions, no rate limiting.

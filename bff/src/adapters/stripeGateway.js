// Stripe gateway adapter (test mode during development).
// The only module that talks to Stripe. Business rules stay in the purchase orchestrator.
import Stripe from 'stripe';

let client = null;
function stripe() {
  if (!client) {
    if (!process.env.STRIPE_SECRET_KEY) throw new Error('Stripe is not configured: set STRIPE_SECRET_KEY');
    client = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return client;
}

// Stripe amounts are integers in the currency's minor unit.
const ZERO_DECIMAL = new Set(['bif', 'clp', 'djf', 'gnf', 'jpy', 'kmf', 'krw', 'mga', 'pyg', 'rwf', 'ugx', 'vnd', 'vuv', 'xaf', 'xof', 'xpf']);
const THREE_DECIMAL = new Set(['bhd', 'jod', 'kwd', 'omr', 'tnd']);

export function checkoutCurrency() {
  return (process.env.STRIPE_CURRENCY || 'usd').toLowerCase();
}

export function toMinorUnits(amount, currency = checkoutCurrency()) {
  if (ZERO_DECIMAL.has(currency)) return Math.round(amount);
  if (THREE_DECIMAL.has(currency)) return Math.round(amount * 100) * 10; // Stripe requires a multiple of 10
  return Math.round(amount * 100);
}

/**
 * Create a hosted Checkout Session for one pending payment.
 * @returns {Promise<{id: string, url: string}>}
 */
export async function createCheckoutSession({ paymentId, userId, email, title, amountMinor, currency, successUrl, cancelUrl }) {
  const session = await stripe().checkout.sessions.create(
    {
      mode: 'payment',
      client_reference_id: userId,
      customer_email: email || undefined,
      metadata: { paymentId },
      payment_intent_data: { metadata: { paymentId } },
      line_items: [
        { quantity: 1, price_data: { currency, unit_amount: amountMinor, product_data: { name: title || 'TunisiaED purchase' } } },
      ],
      success_url: successUrl,
      cancel_url: cancelUrl,
    },
    { idempotencyKey: `checkout_${paymentId}_${amountMinor}` }
  );
  return { id: session.id, url: session.url };
}

/**
 * Verify a webhook delivery and return the event. Throws on a bad signature.
 * @param {Buffer|string} rawBody - The exact bytes Stripe sent
 * @param {string} signature - The Stripe-Signature header
 */
export function verifyWebhookEvent(rawBody, signature) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) throw new Error('Stripe is not configured: set STRIPE_WEBHOOK_SECRET');
  return Stripe.webhooks.constructEvent(rawBody, signature, secret);
}

import crypto from "crypto";

/**
 * Payment gateway abstraction.
 *
 * - When RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET are configured, real Razorpay
 *   orders are created via the REST API and checkout runs through Checkout.js.
 * - Otherwise the app runs a built-in MOCK gateway with an identical
 *   order → authorize → signature-verify lifecycle, so the full payment
 *   pipeline (idempotent verification, transactional slot booking, receipts)
 *   is exercised end-to-end in development.
 */

export type PaymentMode = "razorpay" | "cashfree" | "wallet" | "mock";

export function paymentMode(): PaymentMode {
  if (process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET) return "razorpay";
  if (process.env.CASHFREE_CLIENT_ID && process.env.CASHFREE_CLIENT_SECRET) return "cashfree";
  // No gateway: the wallet is the default (topped up by UPI deposits).
  return "wallet";
}

/** Cashfree sandbox vs production (defaults to sandbox). */
export function cashfreeEnv(): "sandbox" | "production" {
  return process.env.CASHFREE_ENV === "production" ? "production" : "sandbox";
}

function cashfreeBaseUrl(): string {
  return cashfreeEnv() === "production"
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";
}

function cashfreeHeaders(): Record<string, string> {
  return {
    "x-client-id": process.env.CASHFREE_CLIENT_ID ?? "",
    "x-client-secret": process.env.CASHFREE_CLIENT_SECRET ?? "",
    "x-api-version": "2025-01-01",
    "Content-Type": "application/json",
  };
}

/** Server-side truth: is this Cashfree order actually paid? */
export async function getCashfreeOrder(orderId: string): Promise<{ status: string; paymentId: string }> {
  const res = await fetch(`${cashfreeBaseUrl()}/orders/${encodeURIComponent(orderId)}`, {
    headers: cashfreeHeaders(),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Cashfree order lookup failed (${res.status}): ${body}`);
  }
  const order = (await res.json()) as { order_status: string; cf_order_id: number };
  return { status: order.order_status, paymentId: `cf_order_${order.cf_order_id}` };
}

/** Cashfree webhooks: base64(HMAC-SHA256(timestamp + rawBody, clientSecret)). */
export function verifyCashfreeWebhookSignature(
  rawBody: string,
  timestamp: string,
  signature: string,
  secret: string | undefined = process.env.CASHFREE_CLIENT_SECRET
): boolean {
  if (!secret || !timestamp || !signature) return false;
  const expected = crypto.createHmac("sha256", secret).update(timestamp + rawBody).digest("base64");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function publicRazorpayKeyId(): string | null {
  return process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || process.env.RAZORPAY_KEY_ID || null;
}

function mockSecret(): string {
  return `kmr-mock::${process.env.AUTH_SECRET || "dev-secret"}`;
}

function hmacSha256(data: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(data).digest("hex");
}

export type GatewayOrder = {
  orderId: string;
  gateway: PaymentMode;
  amount: number;
  currency: string;
  /** Cashfree checkout session (open with their JS SDK). */
  sessionId?: string;
};

export async function createGatewayOrder(opts: {
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
  customer?: { id: string; email?: string | null; phone?: string | null };
  returnUrl?: string;
}): Promise<GatewayOrder> {
  const mode = paymentMode();

  if (mode === "wallet") {
    // No gateway configured: the order is settled from the KMR wallet balance
    // (topped up by admin-approved UPI deposits) in /api/payments/order.
    return {
      orderId: `order_wallet_${crypto.randomBytes(10).toString("hex")}`,
      gateway: "wallet",
      amount: opts.amountPaise,
      currency: "INR",
    };
  }

  if (mode === "mock") {
    return {
      orderId: `order_mock_${crypto.randomBytes(10).toString("hex")}`,
      gateway: "mock",
      amount: opts.amountPaise,
      currency: "INR",
    };
  }

  if (mode === "cashfree") {
    // Cashfree takes rupees (not paise) and its own order id (<= 50 chars).
    const orderId = `kmr_${crypto.randomBytes(9).toString("hex")}`;
    const res = await fetch(`${cashfreeBaseUrl()}/orders`, {
      method: "POST",
      headers: cashfreeHeaders(),
      body: JSON.stringify({
        order_id: orderId,
        order_amount: opts.amountPaise / 100,
        order_currency: "INR",
        customer_details: {
          customer_id: opts.customer?.id ?? "kmr_guest",
          ...(opts.customer?.email ? { customer_email: opts.customer.email } : {}),
          ...(opts.customer?.phone ? { customer_phone: opts.customer.phone } : {}),
        },
        ...(opts.returnUrl ? { order_meta: { return_url: opts.returnUrl } } : {}),
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Cashfree order creation failed (${res.status}): ${body}`);
    }
    const order = (await res.json()) as { order_id: string; payment_session_id: string };
    return {
      orderId: order.order_id,
      gateway: "cashfree",
      amount: opts.amountPaise,
      currency: "INR",
      sessionId: order.payment_session_id,
    };
  }

  const auth = Buffer.from(
    `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
  ).toString("base64");

  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: `Basic ${auth}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: opts.amountPaise,
      currency: "INR",
      receipt: opts.receipt,
      notes: opts.notes ?? {},
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Razorpay order creation failed (${res.status}): ${body}`);
  }

  const order = (await res.json()) as { id: string; amount: number; currency: string };
  return { orderId: order.id, gateway: "razorpay", amount: order.amount, currency: order.currency };
}

/** Simulates the gateway authorising a payment and returning a signed payload. */
export function mockAuthorize(orderId: string): { paymentId: string; signature: string } {
  const paymentId = `pay_mock_${crypto.randomBytes(10).toString("hex")}`;
  const signature = hmacSha256(`${orderId}|${paymentId}`, mockSecret());
  return { paymentId, signature };
}

export function verifyGatewaySignature(opts: {
  gateway: string;
  orderId: string;
  paymentId: string;
  signature: string;
}): boolean {
  const secret = opts.gateway === "razorpay" ? process.env.RAZORPAY_KEY_SECRET ?? "" : mockSecret();
  if (!secret) return false;
  const expected = hmacSha256(`${opts.orderId}|${opts.paymentId}`, secret);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(opts.signature, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function verifyWebhookSignature(rawBody: string, signature: string): boolean {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return false;
  const expected = hmacSha256(rawBody, secret);
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

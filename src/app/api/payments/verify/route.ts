import { NextRequest, NextResponse } from "next/server";
import { getDb, nowIso } from "@/db";
import { getTournamentById } from "@/db/queries";
import { getSession } from "@/lib/auth";
import { getCashfreeOrder, verifyGatewaySignature } from "@/lib/payments";
import { completeRegistration, RegistrationError } from "@/lib/registration";
import { handleRouteError, HttpError, jsonError } from "@/lib/api";
import { notifyUsers } from "@/lib/notify";
import { clientIp, rateLimit } from "@/lib/ratelimit";
import { z } from "zod";

export const dynamic = "force-dynamic";

const verifySchema = z.object({
  orderId: z.string().min(4),
  // Razorpay/mock return a signed payment; Cashfree is verified server-side.
  paymentId: z.string().min(4).optional(),
  signature: z.string().min(4).optional(),
});

type PaymentRow = {
  id: string;
  order_id: string;
  user_id: string;
  tournament_id: string;
  amount: number;
  gateway: string;
  status: string;
  meta: string;
};

/**
 * Step 2 of checkout: verify the gateway signature and finalise the slot.
 * Idempotent — replayed calls for an already-paid order return the same
 * success payload without double-registering.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return jsonError("Session expired. Log in again.", 401);
    if (!(await rateLimit(`verify:${clientIp(req)}`, 20, 60_000))) {
      return jsonError("Too many attempts. Wait a moment.", 429);
    }

    const body = verifySchema.parse(await req.json());
    const db = getDb();
    const payment = await db.prepare("SELECT * FROM payments WHERE order_id = ?").get<PaymentRow>(body.orderId);

    if (!payment || payment.user_id !== session.sub) {
      return jsonError("Unknown order.", 404);
    }

    if (payment.status === "PAID") {
      return NextResponse.json({ ok: true, alreadyProcessed: true });
    }

    // Sandbox orders must never grant a paid slot in production (C1).
    if (
      payment.gateway === "mock" &&
      process.env.NODE_ENV === "production" &&
      process.env.PAYMENTS_MOCK !== "1"
    ) {
      return jsonError("Payments are not configured — real checkout is required.", 503);
    }

    let gatewayPaymentId = body.paymentId ?? "";
    let gatewaySignature = body.signature ?? "";
    if (payment.gateway === "cashfree") {
      // No client signature: ask Cashfree whether the order is actually paid.
      const order = await getCashfreeOrder(body.orderId);
      if (order.status !== "PAID") {
        return jsonError("Payment not completed yet.", 409);
      }
      gatewayPaymentId = order.paymentId;
      gatewaySignature = "cashfree-verified";
    } else {
      const valid = verifyGatewaySignature({
        gateway: payment.gateway,
        orderId: body.orderId,
        paymentId: body.paymentId ?? "",
        signature: body.signature ?? "",
      });
      if (!valid) {
        await db.prepare("UPDATE payments SET status = 'FAILED' WHERE id = ?").run(payment.id);
        return jsonError("Payment verification failed — signature mismatch.", 400);
      }
    }

    const tournament = await getTournamentById(payment.tournament_id);
    if (!tournament) return jsonError("Tournament not found.", 404);

    const meta = JSON.parse(payment.meta || "{}") as { ign?: string; teamName?: string | null };

    // The webhook may settle the same payment concurrently: claim it with a
    // status guard so only one path registers the slot, and never refund a
    // payment whose slot already exists.
    const markPaid = async (tx: typeof db) =>
      tx
        .prepare(
          "UPDATE payments SET status = 'PAID', gateway_payment_id = ?, signature = ?, paid_at = ? WHERE id = ? AND status = 'CREATED'"
        )
        .run(gatewayPaymentId, gatewaySignature, nowIso(), payment.id);
    const slotExists = async (h: typeof db = db) =>
      Boolean(
        await h
          .prepare("SELECT id FROM registrations WHERE tournament_id = ? AND user_id = ? AND status = 'CONFIRMED'")
          .get(payment.tournament_id, session.sub)
      );

    try {
      await db.transaction(async (tx) => {
        const claimed = await markPaid(tx);
        if (claimed.changes !== 1) {
          // Webhook already settled it — success iff the slot exists.
          if (await slotExists(tx)) return;
          throw new HttpError("Payment is being processed — refresh in a moment.", 409);
        }

        await completeRegistration({
          tournament,
          userId: session.sub,
          username: session.username,
          ign: meta.ign || session.username,
          teamName: meta.teamName,
        });

        await notifyUsers(
          tx,
          [session.sub],
          "Payment successful",
          `${(payment.amount / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" })} paid for ${tournament.title}. Order ${payment.order_id.slice(-8)}.`,
          "payment"
        );
      });
    } catch (err) {
      if (err instanceof RegistrationError) {
        if (await slotExists()) {
          // Slot already granted (webhook won) — money is good, not a refund.
          await markPaid(db);
          return NextResponse.json({ ok: true, alreadyProcessed: true, slug: tournament.slug });
        }
        // Payment succeeded but the lobby filled meanwhile — auto-refund path.
        // The tx rolled back (payment is back at CREATED), so accept either
        // pre-settlement state but never clobber an unrelated status.
        await db
          .prepare("UPDATE payments SET status = 'REFUNDED' WHERE id = ? AND status IN ('CREATED', 'PAID')")
          .run(payment.id);
        throw err;
      }
      throw err;
    }

    return NextResponse.json({ ok: true, slug: tournament.slug });
  } catch (err) {
    return handleRouteError(err);
  }
}

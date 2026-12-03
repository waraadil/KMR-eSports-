import { NextRequest, NextResponse } from "next/server";
import { getDb, nowIso } from "@/db";
import { verifyWebhookSignature } from "@/lib/payments";
import { getTournamentById } from "@/db/queries";
import { completeRegistration, RegistrationError } from "@/lib/registration";
import { notifyUsers } from "@/lib/notify";

export const dynamic = "force-dynamic";

type PaymentRow = {
  id: string;
  order_id: string;
  user_id: string;
  tournament_id: string;
  amount: number;
  status: string;
  meta: string;
};

/**
 * Razorpay webhook receiver (production). Configure the endpoint + secret in
 * the Razorpay dashboard. Handles `payment.captured` so slots are granted
 * even if the player closes the tab before client-side verification.
 *
 * Idempotent: skips payments already PAID/REFUNDED (the /verify route may
 * have won the race), and /verify itself skips PAID payments — so a slot is
 * never granted twice.
 */
export async function POST(req: NextRequest) {
  const raw = await req.text();
  const signature = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, signature)) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }

  const event = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: { id: string; order_id: string } } } };
  if (event.event !== "payment.captured") return NextResponse.json({ ok: true });

  const entity = event.payload?.payment?.entity;
  const orderId = entity?.order_id;
  if (!orderId || !entity?.id) return NextResponse.json({ ok: true });

  const db = getDb();
  const payment = await db
    .prepare("SELECT id, order_id, user_id, tournament_id, amount, status, meta FROM payments WHERE order_id = ?")
    .get<PaymentRow>(orderId);
  // Unknown order, or /verify already settled it (PAID) / it was refunded.
  if (!payment || payment.status !== "CREATED") return NextResponse.json({ ok: true });

  const tournament = await getTournamentById(payment.tournament_id);
  if (!tournament) return NextResponse.json({ ok: true });

  const meta = JSON.parse(payment.meta || "{}") as { ign?: string; teamName?: string | null };
  const user = await db
    .prepare("SELECT username FROM users WHERE id = ?")
    .get<{ username: string }>(payment.user_id);

  try {
    await db.transaction(async (tx) => {
      // Claim the payment first: if /verify is settling concurrently, only
      // one of us moves it out of CREATED.
      const claimed = await tx
        .prepare("UPDATE payments SET status = 'PAID', gateway_payment_id = ?, paid_at = ? WHERE id = ? AND status = 'CREATED'")
        .run(entity!.id, nowIso(), payment.id);
      if (claimed.changes !== 1) return;

      await completeRegistration({
        tournament,
        userId: payment.user_id,
        username: user?.username ?? "",
        ign: meta.ign || user?.username || "",
        teamName: meta.teamName,
      });

      await notifyUsers(
        tx,
        [payment.user_id],
        "Payment successful",
        `${(payment.amount / 100).toLocaleString("en-IN", { style: "currency", currency: "INR" })} paid for ${tournament.title}. Order ${payment.order_id.slice(-8)}.`,
        "payment"
      );
    });
  } catch (err) {
    if (err instanceof RegistrationError) {
      // Lobby filled mid-checkout — money captured, slot impossible: refund.
      // The tx rolled back (payment is back at CREATED).
      await db
        .prepare("UPDATE payments SET status = 'REFUNDED' WHERE id = ? AND status IN ('CREATED', 'PAID')")
        .run(payment.id);
      console.error(`[KMR webhook] refund needed for ${payment.order_id}: ${err.message}`);
    } else {
      // Unexpected failure → leave payment CREATED so /verify (or a retry)
      // can still settle it; Razorpay retries delivery on non-2xx anyway.
      throw err;
    }
  }

  return NextResponse.json({ ok: true });
}

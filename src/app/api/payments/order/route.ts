import { NextRequest, NextResponse } from "next/server";
import { getDb, newId, nowIso } from "@/db";
import { getTournamentById, getRegistrationFor } from "@/db/queries";
import { getSession } from "@/lib/auth";
import { registrationInputSchema } from "@/lib/validators";
import { handleRouteError, HttpError, jsonError } from "@/lib/api";
import { rateLimit } from "@/lib/ratelimit";
import { completeRegistration, RegistrationError } from "@/lib/registration";
import { formatINR } from "@/lib/format";

export const dynamic = "force-dynamic";

/**
 * Step 1 of checkout: pay a paid tournament slot from the KMR wallet.
 * The wallet is topped up with UPI deposits (see /api/wallet/deposit), so no
 * payment gateway is involved. Debit + payment record + slot are one
 * transaction: either the slot is booked or nothing is charged.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return jsonError("Log in to register for tournaments.", 401);
    if (!(await rateLimit(`order:${session.sub}`, 12, 60_000))) {
      return jsonError("Slow down — too many payment attempts.", 429);
    }

    const body = registrationInputSchema.parse(await req.json());
    const tournament = await getTournamentById(body.tournamentId);
    if (!tournament) return jsonError("Tournament not found.", 404);
    if (tournament.status !== "UPCOMING" && tournament.status !== "LIVE") {
      return jsonError("Registrations are closed for this tournament.", 409);
    }
    if (tournament.entry_fee <= 0) return jsonError("This tournament is free — no payment needed.", 400);
    if (await getRegistrationFor(tournament.id, session.sub)) {
      return jsonError("You already have a slot in this tournament.", 409);
    }
    if (tournament.filled_slots >= tournament.max_slots) {
      return jsonError("Lobby is full — all slots are taken.", 409);
    }

    const db = getDb();
    const paymentId = newId("pay");

    try {
      await db.transaction(async (tx) => {
        const debited = await tx
          .prepare("UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ? AND wallet_balance >= ?")
          .run(tournament.entry_fee, session.sub, tournament.entry_fee);
        if (debited.changes !== 1) {
          throw new HttpError(
            `Insufficient wallet balance (${formatINR(tournament.entry_fee)} needed). Add money to your wallet first.`,
            402
          );
        }

        // Ledger row for the entry (gateway 'wallet' marks it refundable).
        await tx
          .prepare(
            `INSERT INTO payments (id, order_id, user_id, tournament_id, amount, currency, gateway, status, paid_at, created_at)
             VALUES (?, ?, ?, ?, ?, 'INR', 'wallet', 'PAID', ?, ?)`
          )
          .run(paymentId, `order_${paymentId}`, session.sub, tournament.id, tournament.entry_fee, nowIso(), nowIso());
        await tx
          .prepare(
            `INSERT INTO wallet_transactions (id, user_id, amount, type, note, created_at)
             VALUES (?, ?, ?, 'ENTRY_FEE', ?, ?)`
          )
          .run(`wtx_${paymentId}`, session.sub, -tournament.entry_fee, `Entry fee for ${tournament.title}`, nowIso());

        await completeRegistration({
          tournament,
          userId: session.sub,
          username: session.username,
          ign: body.ign,
          teamName: body.teamName,
        });
      });
    } catch (err) {
      // Slot problem: the whole transaction (including the debit) rolled back.
      if (err instanceof RegistrationError) return jsonError(err.message, err.status);
      throw err;
    }

    return NextResponse.json({ ok: true, mode: "wallet", slug: tournament.slug });
  } catch (err) {
    return handleRouteError(err);
  }
}

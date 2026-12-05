import { NextRequest, NextResponse } from "next/server";
import { getDb, newId, nowIso } from "@/db";
import { getSession } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/api";
import { notifyUsers } from "@/lib/notify";
import { formatINR } from "@/lib/format";
import { rateLimit } from "@/lib/ratelimit";
import { MIN_WITHDRAW_PAISE } from "@/lib/wallet";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  amountPaise: z.number().int().min(MIN_WITHDRAW_PAISE, "Minimum withdrawal is ₹67"),
  upiId: z
    .string()
    .trim()
    .regex(/^[\w.\-]{2,}@[a-zA-Z][a-zA-Z0-9]{1,}$/, "Enter a valid UPI ID (e.g. name@okhdfcbank)"),
});

/**
 * Player withdrawal request: debits the wallet immediately and queues a
 * PENDING withdrawal for the ops team, who settle it manually to the
 * player's UPI ID and mark it PAID (or REJECTED, which refunds the wallet).
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return jsonError("Unauthorized.", 401);
    // Each request debits the wallet and queues ops work — cap the rate.
    if (!(await rateLimit(`withdraw:${session.sub}`, 5, 60_000))) {
      return jsonError("Too many withdrawal requests — wait a minute.", 429);
    }
    const { amountPaise, upiId } = schema.parse(await req.json());

    const db = getDb();

    // All checks + writes inside one serialised transaction (C2): two
    // concurrent withdrawals can't overdraw or double-book.
    const result = await db.transaction(async (tx) => {
      const user = await tx
        .prepare("SELECT wallet_balance FROM users WHERE id = ?")
        .get<{ wallet_balance: number }>(session.sub);
      if (amountPaise > (user?.wallet_balance ?? 0)) {
        return { ok: false as const, message: "Insufficient wallet balance.", status: 400 };
      }

      const existing = await tx
        .prepare("SELECT id FROM withdrawals WHERE user_id = ? AND status = 'PENDING'")
        .get(session.sub);
      if (existing) {
        return {
          ok: false as const,
          message: "You already have a withdrawal in progress — wait for it to settle.",
          status: 409,
        };
      }

      const debited = await tx
        .prepare("UPDATE users SET wallet_balance = wallet_balance - ? WHERE id = ? AND wallet_balance >= ?")
        .run(amountPaise, session.sub, amountPaise);
      if (debited.changes !== 1) {
        return { ok: false as const, message: "Insufficient wallet balance.", status: 400 };
      }
      await tx
        .prepare(
          `INSERT INTO withdrawals (id, user_id, amount, upi_id, status, created_at)
           VALUES (?, ?, ?, ?, 'PENDING', ?)`
        )
        .run(newId("wd"), session.sub, amountPaise, upiId, nowIso());
      await tx
        .prepare(
          `INSERT INTO wallet_transactions (id, user_id, amount, type, note, created_at)
           VALUES (?, ?, ?, 'WITHDRAWAL', ?, ?)`
        )
        .run(newId("wtx"), session.sub, -amountPaise, `Withdrawal to ${upiId} (pending settlement)`, nowIso());
      await notifyUsers(
        tx,
        [session.sub],
        "Withdrawal requested",
        `${formatINR(amountPaise)} is queued for payout to ${upiId}. Settled within 24 hours.`,
        "payment"
      );
      return { ok: true as const };
    });

    if (!result.ok) return jsonError(result.message, result.status);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}

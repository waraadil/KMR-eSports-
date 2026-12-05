import { NextRequest, NextResponse } from "next/server";
import { getDb, newId, nowIso } from "@/db";
import { getSession } from "@/lib/auth";
import { handleRouteError, HttpError, jsonError } from "@/lib/api";
import { notifyAdmins, notifyUsers } from "@/lib/notify";
import { formatINR } from "@/lib/format";
import { rateLimit } from "@/lib/ratelimit";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  amountPaise: z.number().int().min(100, "Minimum deposit is ₹1").max(10_000_000, "Maximum deposit is ₹1,00,000"),
  utr: z
    .string()
    .trim()
    .regex(/^[a-zA-Z0-9]{6,40}$/, "Enter the UPI transaction reference (UTR) from your payment app"),
  remark: z.string().trim().max(40).optional(),
});

/**
 * Player deposit request: the player pays the ops UPI ID directly, then
 * submits the UTR here. An admin verifies the payment and credits the wallet
 * (see /api/admin/deposits). No gateway, no fees.
 *
 * Anti-abuse: one pending request per player, UTRs are unique (a reference
 * can be claimed once ever), and the amount is capped.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return jsonError("Unauthorized.", 401);
    if (!(await rateLimit(`deposit:${session.sub}`, 5, 60_000))) {
      return jsonError("Too many deposit requests — wait a minute.", 429);
    }
    const body = schema.parse(await req.json());
    const amountPaise = body.amountPaise;
    const utr = body.utr.toUpperCase();
    const remark = body.remark ?? "";
    const db = getDb();
    const depositId = newId("dep");

    try {
      await db.transaction(async (tx) => {
        // One open request per player: the admin queue can't be flooded and a
        // player can't stack claims while one is being verified.
        const pending = await tx
          .prepare("SELECT id FROM deposits WHERE user_id = ? AND status = 'PENDING'")
          .get<{ id: string }>(session.sub);
        if (pending) throw new HttpError("You already have a deposit awaiting verification.", 409);

        // A UTR can be claimed once, ever (approved, rejected or pending).
        const dup = await tx.prepare("SELECT id FROM deposits WHERE utr = ?").get<{ id: string }>(utr);
        if (dup) throw new HttpError("That UTR was already submitted.", 409);

        await tx
          .prepare(
            `INSERT INTO deposits (id, user_id, amount, utr, remark, status, created_at)
             VALUES (?, ?, ?, ?, ?, 'PENDING', ?)`
          )
          .run(depositId, session.sub, amountPaise, utr, remark, nowIso());
        await notifyUsers(
          tx,
          [session.sub],
          "Deposit submitted",
          `${formatINR(amountPaise)} is pending verification (UTR ${utr}). The wallet is credited once an admin confirms it.`,
          "payment"
        );
        await notifyAdmins(
          tx,
          "New wallet deposit",
          `${session.username} submitted ${formatINR(amountPaise)} (UTR ${utr}${remark ? `, remark ${remark}` : ""}) for verification.`,
          "payment"
        );
      });
    } catch (err) {
      // Unique index on utr: a concurrent duplicate slipped past the check.
      if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
        return jsonError("That UTR was already submitted.", 409);
      }
      throw err;
    }

    return NextResponse.json({ ok: true, depositId });
  } catch (err) {
    return handleRouteError(err);
  }
}

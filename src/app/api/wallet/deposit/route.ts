import { NextRequest, NextResponse } from "next/server";
import { getDb, newId, nowIso } from "@/db";
import { getSession } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/api";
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
});

/**
 * Player deposit request: the player pays the ops UPI ID directly, then
 * submits the UTR here. An admin verifies the payment and credits the wallet
 * (see /api/admin/deposits). No gateway, no fees.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session) return jsonError("Unauthorized.", 401);
    if (!(await rateLimit(`deposit:${session.sub}`, 5, 60_000))) {
      return jsonError("Too many deposit requests — wait a minute.", 429);
    }
    const { amountPaise, utr } = schema.parse(await req.json());
    const db = getDb();

    const dup = await db
      .prepare("SELECT id FROM deposits WHERE utr = ?")
      .get<{ id: string }>(utr);
    if (dup) return jsonError("That UTR was already submitted.", 409);

    await db.transaction(async (tx) => {
      await tx
        .prepare(
          `INSERT INTO deposits (id, user_id, amount, utr, status, created_at)
           VALUES (?, ?, ?, ?, 'PENDING', ?)`
        )
        .run(newId("dep"), session.sub, amountPaise, utr, nowIso());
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
        `${session.username} submitted ${formatINR(amountPaise)} (UTR ${utr}) for verification.`,
        "payment"
      );
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}

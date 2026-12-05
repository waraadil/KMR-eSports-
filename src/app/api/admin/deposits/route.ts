import { NextRequest, NextResponse } from "next/server";
import { getDb, nowIso } from "@/db";
import { getSession } from "@/lib/auth";
import { handleRouteError, jsonError } from "@/lib/api";
import { notifyUsers } from "@/lib/notify";
import { formatINR } from "@/lib/format";
import { z } from "zod";

export const dynamic = "force-dynamic";

const schema = z.object({
  id: z.string().min(3),
  action: z.enum(["APPROVED", "REJECTED"]),
  note: z.string().max(200).optional(),
});

type DepositRow = {
  id: string;
  user_id: string;
  amount: number;
  utr: string;
  status: string;
};

/**
 * Admin: approve a UPI deposit (credits the wallet) or reject it.
 * Approving is idempotent-guarded by the status check inside the transaction,
 * so a double tap can never credit twice.
 */
export async function POST(req: NextRequest) {
  try {
    const session = await getSession();
    if (!session || session.role !== "ADMIN") return jsonError("Admin access required.", 403);

    const { id, action, note } = schema.parse(await req.json());
    const db = getDb();
    const deposit = await db.prepare("SELECT * FROM deposits WHERE id = ?").get<DepositRow>(id);
    if (!deposit) return jsonError("Deposit not found.", 404);

    await db.transaction(async (tx) => {
      const claimed = await tx
        .prepare("UPDATE deposits SET status = ?, note = ?, processed_at = ? WHERE id = ? AND status = 'PENDING'")
        .run(action, note ?? "", nowIso(), id);
      if (claimed.changes !== 1) return; // already processed

      if (action === "APPROVED") {
        await tx
          .prepare("UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?")
          .run(deposit.amount, deposit.user_id);
        await tx
          .prepare(
            `INSERT INTO wallet_transactions (id, user_id, amount, type, note, created_at)
             VALUES (?, ?, ?, 'DEPOSIT', ?, ?)`
          )
          .run(`wtx_dep_${deposit.id}`, deposit.user_id, deposit.amount, `UPI deposit (UTR ${deposit.utr})`, nowIso());
        await notifyUsers(
          tx,
          [deposit.user_id],
          "Deposit approved",
          `${formatINR(deposit.amount)} was added to your KMR wallet.`,
          "payment"
        );
      } else {
        await notifyUsers(
          tx,
          [deposit.user_id],
          "Deposit rejected",
          `Your ${formatINR(deposit.amount)} deposit (UTR ${deposit.utr}) could not be verified${note ? `: ${note}` : ""}.`,
          "payment"
        );
      }
    });

    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleRouteError(err);
  }
}

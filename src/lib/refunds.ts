import type { Db } from "@/db";
import { nowIso } from "@/db";
import { notifyUsers } from "@/lib/notify";
import { formatINR } from "@/lib/format";

/**
 * Refunds every wallet-paid entry fee for a tournament and marks those
 * entries refunded. Must run inside a transaction. Gateway payments are left
 * untouched (real money needs a gateway refund). Idempotent: the payment
 * status guard means a second call refunds nothing.
 */
export async function refundWalletEntries(
  tx: Db,
  tournamentId: string,
  title: string,
  reason: string
): Promise<number> {
  const rows = await tx
    .prepare(
      `SELECT id, user_id, amount FROM payments
       WHERE tournament_id = ? AND gateway = 'wallet' AND status = 'PAID'`
    )
    .all<{ id: string; user_id: string; amount: number }>(tournamentId);

  let refunded = 0;
  for (const r of rows) {
    const claimed = await tx
      .prepare("UPDATE payments SET status = 'REFUNDED' WHERE id = ? AND status = 'PAID'")
      .run(r.id);
    if (claimed.changes !== 1) continue;

    await tx
      .prepare("UPDATE users SET wallet_balance = wallet_balance + ? WHERE id = ?")
      .run(r.amount, r.user_id);
    await tx
      .prepare(
        `INSERT INTO wallet_transactions (id, user_id, amount, type, note, created_at)
         VALUES (?, ?, ?, 'REFUND', ?, ?)`
      )
      .run(`wtx_ref_${r.id}`.slice(0, 64), r.user_id, r.amount, `Refund: ${title} (${reason})`, nowIso());
    await tx
      .prepare(
        "UPDATE registrations SET status = 'REFUNDED' WHERE tournament_id = ? AND user_id = ? AND status = 'CONFIRMED'"
      )
      .run(tournamentId, r.user_id);
    await notifyUsers(
      tx,
      [r.user_id],
      "Entry fee refunded",
      `${formatINR(r.amount)} for ${title} was refunded to your wallet (${reason}).`,
      "payment"
    );
    refunded++;
  }
  return refunded;
}

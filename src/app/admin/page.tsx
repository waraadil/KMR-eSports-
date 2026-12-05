import Link from "next/link";
import {
  Activity, CircleDollarSign, Gamepad2, LifeBuoy, Plus, Radio, Swords, Users, Wallet,
} from "lucide-react";
import PageShell from "@/components/site/PageShell";
import Section from "@/components/site/Section";
import Reveal from "@/components/motion/Reveal";
import StatusControl from "@/components/admin/StatusControl";
import DeleteTournamentButton from "@/components/admin/DeleteTournamentButton";
import WithdrawalsPanel, { type WithdrawalRow } from "@/components/admin/WithdrawalsPanel";
import DepositsPanel, { type DepositRow } from "@/components/admin/DepositsPanel";
import RoleManagerPanel, { type AdminUserRow } from "@/components/admin/RoleManagerPanel";
import { getDb } from "@/db";
import { requireAdmin } from "@/lib/auth";
import { getAdminOverview, listTournaments } from "@/db/queries";
import { formatDateTime, formatINR } from "@/lib/format";

export const dynamic = "force-dynamic";

export const metadata = { title: "Admin" };

export default async function AdminPage() {
  const admin = await requireAdmin();
  const isAdmin = admin.role === "ADMIN";
  const [overview, tournaments] = await Promise.all([
    getAdminOverview(),
    listTournaments({ includeCancelled: true }),
  ]);
  // Money movement (withdrawals, GMV, prizes) is ADMIN-only; organizers run
  // tournaments and support. The withdrawals API enforces the same split.
  const withdrawals = isAdmin
    ? await getDb()
        .prepare(
          `SELECT w.id, w.amount, w.upi_id, w.status, w.note, w.created_at, w.processed_at,
                  u.username, u.email, u.avatar_color, u.avatar
           FROM withdrawals w JOIN users u ON u.id = w.user_id
           ORDER BY CASE w.status WHEN 'PENDING' THEN 0 ELSE 1 END, w.created_at DESC
           LIMIT 100`
        )
        .all<WithdrawalRow>()
    : [];
  const pendingWithdrawals = withdrawals.filter((w) => w.status === "PENDING");
  const deposits = isAdmin
    ? await getDb()
        .prepare(
          `SELECT d.id, d.amount, d.utr, d.remark, d.status, d.created_at,
                  u.username, u.email, u.avatar_color, u.avatar
           FROM deposits d JOIN users u ON u.id = d.user_id
           ORDER BY CASE d.status WHEN 'PENDING' THEN 0 ELSE 1 END, d.created_at DESC
           LIMIT 100`
        )
        .all<DepositRow>()
    : [];
  const pendingDeposits = deposits.filter((d) => d.status === "PENDING");
  const supportCounts = await getDb()
    .prepare(
      `SELECT
         (SELECT COUNT(*) FROM support_threads WHERE status = 'OPEN') AS open_threads,
         (SELECT COUNT(*) FROM password_resets WHERE status = 'PENDING' AND expires_at > datetime('now')) AS pending_resets`
    )
    .get<{ open_threads: number; pending_resets: number }>();
  const openSupport = (supportCounts?.open_threads ?? 0) + (supportCounts?.pending_resets ?? 0);
  // Role manager is ADMIN-only (the API enforces it too; don't query for ORGANIZERs).
  const adminUsers =
    admin.role === "ADMIN"
      ? await getDb()
          .prepare(
            "SELECT id, username, email, role, avatar_color, avatar, created_at FROM users ORDER BY created_at DESC LIMIT 100"
          )
          .all<AdminUserRow>()
      : [];

  const cards = [
    ...(isAdmin
      ? [{ label: "Registered players", value: String(overview.players), icon: Users }]
      : []),
    { label: "Tournaments", value: String(overview.tournaments), icon: Gamepad2 },
    { label: "Live right now", value: String(overview.live), icon: Radio },
    { label: "Total registrations", value: String(overview.registrations), icon: Activity },
    ...(isAdmin
      ? [
          { label: "Entry fees collected", value: formatINR(overview.gmv), icon: CircleDollarSign },
          { label: "Prizes paid out", value: formatINR(overview.paidOut), icon: Wallet },
        ]
      : []),
  ];

  return (
    <PageShell theme="theme-rose">
      <Section className="pt-36 md:pt-40">
        <Reveal>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <p className="eyebrow mb-4">Control room</p>
              <h1 className="font-display text-4xl font-bold leading-[1.04] tracking-tightest text-white md:text-[3rem]">
                Tournament <span className="text-accent text-glow">ops</span>
              </h1>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Link
                href="/admin/support"
                className="btn-ghost relative inline-flex items-center gap-2 rounded-full px-6 py-4 font-tech text-[12px] font-bold uppercase tracking-[0.16em] text-zinc-200"
              >
                <LifeBuoy size={15} /> Support
                {openSupport > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 grid h-6 min-w-6 place-items-center rounded-full bg-accent px-1.5 font-display text-[11px] font-bold text-void-950">
                    {openSupport}
                  </span>
                )}
              </Link>
              <Link
                href="/admin/tournaments/new"
                className="btn-accent inline-flex items-center gap-2 rounded-full px-7 py-4 font-tech text-[12px] font-bold uppercase tracking-[0.16em]"
              >
                <Plus size={15} /> New tournament
              </Link>
            </div>
          </div>
        </Reveal>

        <Reveal delay={0.08}>
          <div className="mt-12 grid grid-cols-2 gap-6 md:grid-cols-3 lg:grid-cols-6">
            {cards.map((c) => (
              <div key={c.label} className="card p-5">
                <c.icon size={16} className="text-accent" />
                <p className="mt-4 truncate font-display text-xl font-bold text-white">{c.value}</p>
                <p className="mt-1 font-tech text-[9.5px] uppercase tracking-[0.16em] text-zinc-500">{c.label}</p>
              </div>
            ))}
          </div>
        </Reveal>

        <Reveal delay={0.14}>
          <div className="card mt-10 overflow-hidden">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-7 py-5">
              <h2 className="flex items-center gap-2.5 font-display text-lg font-bold text-white">
                <Swords size={17} className="text-accent" /> All tournaments
              </h2>
            </div>
            {/* mobile: stacked cards (the 7-column table squeezed phone widths) */}
            <div className="divide-y divide-white/[0.04] md:hidden">
              {tournaments.map((t) => (
                <div key={t.id} className="p-5">
                  <Link
                    href={`/admin/tournaments/${t.id}`}
                    className="block truncate text-[14px] font-semibold text-white hover:text-accent"
                  >
                    {t.title}
                  </Link>
                  <p className="mt-1 font-tech text-[10px] uppercase tracking-[0.14em] text-zinc-500">
                    {t.game_name} · {formatDateTime(t.starts_at)}
                  </p>
                  <p className="mt-1 text-[12px] text-zinc-400">
                    {t.filled_slots}/{t.max_slots} slots · {formatINR(t.prize_pool)} prize ·{" "}
                    {t.entry_fee === 0 ? "Free" : formatINR(t.entry_fee)} entry
                  </p>
                  <Link
                    href={`/admin/tournaments/${t.id}#room`}
                    className="mt-1 block font-tech text-[9.5px] uppercase tracking-[0.14em] text-zinc-500 hover:text-accent"
                  >
                    Room ID / pass →
                  </Link>
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                    <StatusControl tournamentId={t.id} current={t.status} />
                    <DeleteTournamentButton tournamentId={t.id} title={t.title} compact />
                  </div>
                </div>
              ))}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <table className="w-full min-w-[860px] text-left">
                <thead>
                  <tr className="border-b border-white/[0.06] font-tech text-[10px] uppercase tracking-[0.18em] text-zinc-500">
                    <th className="px-7 py-4 font-semibold">Tournament</th>
                    <th className="px-4 py-4 font-semibold">Game</th>
                    <th className="px-4 py-4 font-semibold">Starts</th>
                    <th className="px-4 py-4 text-center font-semibold">Slots</th>
                    <th className="px-4 py-4 text-right font-semibold">Prize</th>
                    <th className="px-4 py-4 text-right font-semibold">Entry</th>
                    <th className="px-7 py-4 text-right font-semibold">Lifecycle</th>
                  </tr>
                </thead>
                <tbody>
                  {tournaments.map((t) => (
                    <tr key={t.id} className="border-b border-white/[0.04] transition-colors hover:bg-white/[0.02]">
                      <td className="px-7 py-4">
                        <Link href={`/admin/tournaments/${t.id}`} className="text-[13.5px] font-semibold text-white hover:text-accent">
                          {t.title}
                        </Link>
                        <Link
                          href={`/admin/tournaments/${t.id}#room`}
                          className="mt-0.5 block font-tech text-[9.5px] uppercase tracking-[0.14em] text-zinc-500 transition-colors hover:text-accent"
                        >
                          Room ID / pass →
                        </Link>
                      </td>
                      <td className="px-4 py-4 text-[12.5px] text-zinc-400">{t.game_name}</td>
                      <td className="px-4 py-4 text-[12.5px] text-zinc-400">{formatDateTime(t.starts_at)}</td>
                      <td className="px-4 py-4 text-center text-[12.5px] text-zinc-300">
                        {t.filled_slots}/{t.max_slots}
                      </td>
                      <td className="px-4 py-4 text-right text-[12.5px] font-medium text-zinc-200">
                        {formatINR(t.prize_pool)}
                      </td>
                      <td className="px-4 py-4 text-right text-[12.5px] text-zinc-400">
                        {t.entry_fee === 0 ? "Free" : formatINR(t.entry_fee)}
                      </td>
                      <td className="px-7 py-4">
                        <div className="flex items-center justify-end gap-2">
                          <StatusControl tournamentId={t.id} current={t.status} />
                          <DeleteTournamentButton tournamentId={t.id} title={t.title} compact />
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </Reveal>

        {/* UPI deposit verification queue — ADMIN only */}
        {isAdmin && (
          <Reveal delay={0.15}>
            <div className="card mt-6 p-7 md:p-8">
              <h2 className="flex items-center gap-2.5 font-display text-lg font-bold text-white">
                <Wallet size={17} className="text-accent" /> Deposit requests
                {pendingDeposits.length > 0 && (
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 font-tech text-[10px] font-bold uppercase tracking-wider text-accent">
                    {pendingDeposits.length} pending
                  </span>
                )}
              </h2>
              <p className="mt-2 text-[12.5px] text-zinc-500">
                Check the player&apos;s UPI payment in your bank/UPI app against the UTR, then credit the
                wallet. Crediting is atomic — a double tap can&apos;t pay twice.
              </p>
              <DepositsPanel deposits={deposits} />
            </div>
          </Reveal>
        )}

        {/* withdrawal settlement queue — ADMIN only (API is ADMIN-only too) */}
        {isAdmin && (
          <Reveal delay={0.18}>
            <div className="card mt-6 p-7 md:p-8">
              <h2 className="flex items-center gap-2.5 font-display text-lg font-bold text-white">
                <Wallet size={17} className="text-accent" /> Withdrawal requests
                {pendingWithdrawals.length > 0 && (
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 font-tech text-[10px] font-bold uppercase tracking-wider text-accent">
                    {pendingWithdrawals.length} pending
                  </span>
                )}
              </h2>
              <p className="mt-2 text-[12.5px] text-zinc-500">
                Pay the player manually to their UPI ID, then mark as paid. Rejecting refunds the
                amount to the player&apos;s KMR wallet automatically.
              </p>
              <WithdrawalsPanel withdrawals={withdrawals} />
            </div>
          </Reveal>
        )}

        {/* staff role management — ADMIN only */}
        {admin.role === "ADMIN" && (
          <Reveal delay={0.22}>
            <div className="card mt-6 p-7 md:p-8">
              <h2 className="flex items-center gap-2.5 font-display text-lg font-bold text-white">
                <Users size={17} className="text-accent" /> Staff &amp; roles
              </h2>
              <p className="mt-2 text-[12.5px] text-zinc-500">
                Promote trusted players to organizer so they can run tournaments and handle support.
                Changes apply on the user&apos;s next request — no re-login needed.
              </p>
              <RoleManagerPanel users={adminUsers} selfId={admin.id} />
            </div>
          </Reveal>
        )}
      </Section>
    </PageShell>
  );
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowUpRight, ArrowDownLeft, IndianRupee, Loader2, Wallet } from "lucide-react";
import { formatINR } from "@/lib/format";
import { MIN_WITHDRAW_PAISE } from "@/lib/wallet";
import AddMoneyModal from "./AddMoneyModal";

export default function WalletCard({
  balance,
  lifetime,
  deposits = [],
}: {
  balance: number;
  lifetime: number;
  deposits?: { id: string; amount: number; utr: string; status: string; created_at: string }[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [showWithdraw, setShowWithdraw] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [upiId, setUpiId] = useState("");
  const [wdAmount, setWdAmount] = useState("");

  // ring shows how much of lifetime earnings remains in balance
  const pct = lifetime > 0 ? Math.min(1, balance / lifetime) : 0;
  const R = 52;
  const C = 2 * Math.PI * R;

  async function withdraw() {
    const amountPaise = Math.round(parseFloat(wdAmount || "0") * 100);
    if (amountPaise < MIN_WITHDRAW_PAISE) {
      setMsg(`Minimum withdrawal is ${formatINR(MIN_WITHDRAW_PAISE)}.`);
      return;
    }
    if (amountPaise > balance) {
      setMsg("Amount is more than your wallet balance.");
      return;
    }
    if (!/^[\w.\-]{2,}@[a-zA-Z][a-zA-Z0-9]{1,}$/.test(upiId.trim())) {
      setMsg("Enter a valid UPI ID (e.g. name@okhdfcbank).");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/wallet/withdraw", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountPaise, upiId: upiId.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Withdrawal failed");
      setMsg("Withdrawal queued — paid out within 24h. Track it in notifications.");
      setShowWithdraw(false);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Withdrawal failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card relative overflow-hidden p-6">
      <div
        className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full blur-3xl"
        style={{ background: "var(--accent-soft)" }}
      />
      <div className="flex items-center justify-between">
        <p className="flex items-center gap-2 font-tech text-[10px] uppercase tracking-[0.2em] text-zinc-500">
          <Wallet size={13} className="text-accent" /> KMR wallet
        </p>
        <span className="rounded-full bg-white/[0.05] px-2.5 py-1 font-tech text-[9px] uppercase tracking-[0.16em] text-zinc-500">
          INR
        </span>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-4 sm:gap-6">
        <div className="relative grid h-[96px] w-[96px] shrink-0 place-items-center sm:h-[120px] sm:w-[120px]">
          <svg viewBox="0 0 120 120" className="absolute inset-0 -rotate-90">
            <circle cx="60" cy="60" r={R} fill="none" stroke="rgba(255,255,255,.07)" strokeWidth="9" />
            <motion.circle
              cx="60"
              cy="60"
              r={R}
              fill="none"
              stroke="var(--accent)"
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={C}
              initial={{ strokeDashoffset: C }}
              animate={{ strokeDashoffset: C * (1 - pct) }}
              transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }}
            />
          </svg>
          <IndianRupee size={22} className="text-accent" />
        </div>
        <div className="min-w-0 flex-1 basis-[180px]">
          <p className="break-words font-display text-[22px] font-bold leading-tight text-white tabular-nums sm:text-[26px]">
            {formatINR(balance, { decimals: true })}
          </p>
          <p className="mt-1 text-[12px] text-zinc-500">
            Lifetime winnings <span className="font-semibold text-zinc-300">{formatINR(lifetime)}</span>
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              onClick={() => {
                setAddOpen(true);
                setMsg("");
              }}
              className="btn-accent inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 font-tech text-[10px] font-bold uppercase tracking-[0.14em]"
            >
              <ArrowDownLeft size={12} /> Add money
            </button>
            <button
              onClick={() => {
                setShowWithdraw((v) => !v);
                setMsg("");
              }}
              className="btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 font-tech text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-300"
            >
              <ArrowUpRight size={12} /> Withdraw
            </button>
          </div>
        </div>
      </div>

      {showWithdraw && (
        <div className="mt-5 space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
          <p className="text-[12.5px] text-zinc-400">
            Paid out to your UPI ID and settled within 24 hours. Minimum{" "}
            {formatINR(MIN_WITHDRAW_PAISE)} · available {formatINR(balance)}.
          </p>
          <div className="flex gap-2">
            <input
              className="input !py-2.5 text-[13px]"
              placeholder="Amount (₹)"
              inputMode="decimal"
              value={wdAmount}
              onChange={(e) => setWdAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            />
            <button
              type="button"
              onClick={() => setWdAmount((balance / 100).toFixed(0))}
              className="shrink-0 rounded-full border border-white/10 px-4 font-tech text-[9.5px] uppercase tracking-[0.14em] text-zinc-300"
            >
              Max
            </button>
          </div>
          <input
            className="input !py-2.5 text-[13px]"
            placeholder="Your UPI ID — name@okhdfcbank"
            value={upiId}
            onChange={(e) => setUpiId(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
          />
          <button
            onClick={withdraw}
            disabled={busy}
            className="btn-accent inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 font-tech text-[11px] font-bold uppercase tracking-[0.14em] disabled:opacity-60"
          >
            {busy ? <Loader2 size={13} className="animate-spin" /> : <ArrowUpRight size={13} />}
            Withdraw
          </button>
        </div>
      )}

      {deposits.length > 0 && (
        <div className="mt-5 border-t border-white/[0.07] pt-4">
          <p className="font-tech text-[9.5px] uppercase tracking-[0.18em] text-zinc-500">Recent deposits</p>
          <ul className="mt-2 space-y-1.5">
            {deposits.map((d) => (
              <li key={d.id} className="flex items-center justify-between gap-2 text-[12px]">
                <span className="min-w-0 truncate text-zinc-400">
                  {formatINR(d.amount)} · {d.utr}
                </span>
                <span
                  className={`shrink-0 ${
                    d.status === "APPROVED"
                      ? "font-tech text-[9px] uppercase tracking-[0.14em] text-emerald-300"
                      : d.status === "REJECTED"
                        ? "font-tech text-[9px] uppercase tracking-[0.14em] text-red-400"
                        : "font-tech text-[9px] uppercase tracking-[0.14em] text-amber-300"
                  }`}
                >
                  {d.status}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {msg && <p className="mt-4 text-[12px] font-medium text-zinc-400">{msg}</p>}

      {addOpen && <AddMoneyModal onClose={() => setAddOpen(false)} />}
    </div>
  );
}

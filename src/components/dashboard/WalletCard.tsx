"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { ArrowUpRight, ArrowDownLeft, IndianRupee, Loader2, Wallet } from "lucide-react";
import { formatINR } from "@/lib/format";
import { MIN_WITHDRAW_PAISE } from "@/lib/wallet";

type Tab = "withdraw" | "add";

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
  const [tab, setTab] = useState<Tab | null>(null);
  const [upiId, setUpiId] = useState("");
  const [amount, setAmount] = useState("");
  const [utr, setUtr] = useState("");
  const [copied, setCopied] = useState(false);

  const depositUpi = process.env.NEXT_PUBLIC_DEPOSIT_UPI ?? "";

  // ring shows how much of lifetime earnings remains in balance
  const pct = lifetime > 0 ? Math.min(1, balance / lifetime) : 0;
  const R = 52;
  const C = 2 * Math.PI * R;

  const amountPaise = () => Math.round(parseFloat(amount || "0") * 100);

  async function withdraw() {
    if (balance < MIN_WITHDRAW_PAISE) {
      setMsg(`Minimum withdrawal is ${formatINR(MIN_WITHDRAW_PAISE)}.`);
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
        body: JSON.stringify({ amountPaise: balance, upiId: upiId.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Withdrawal failed");
      setMsg("Withdrawal queued — paid out within 24h. Track it in notifications.");
      setTab(null);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Withdrawal failed");
    } finally {
      setBusy(false);
    }
  }

  async function deposit() {
    if (amountPaise() < 100) {
      setMsg("Enter an amount (₹1 or more).");
      return;
    }
    if (!/^[a-zA-Z0-9]{6,40}$/.test(utr.trim())) {
      setMsg("Enter the UTR / transaction reference from your payment app.");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const res = await fetch("/api/wallet/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountPaise: amountPaise(), utr: utr.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Deposit failed");
      setMsg("Deposit submitted — the wallet is credited once it's verified.");
      setAmount("");
      setUtr("");
      setTab(null);
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Deposit failed");
    } finally {
      setBusy(false);
    }
  }

  async function copyUpi() {
    try {
      await navigator.clipboard.writeText(depositUpi);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* clipboard blocked */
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
              onClick={() => { setTab(tab === "add" ? null : "add"); setMsg(""); }}
              className="btn-accent inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 font-tech text-[10px] font-bold uppercase tracking-[0.14em]"
            >
              <ArrowDownLeft size={12} /> Add money
            </button>
            <button
              onClick={() => { setTab(tab === "withdraw" ? null : "withdraw"); setMsg(""); }}
              className="btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2.5 font-tech text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-300"
            >
              <ArrowUpRight size={12} /> Withdraw
            </button>
          </div>
        </div>
      </div>

      {tab === "add" && (
        <div className="mt-5 space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
          <p className="font-tech text-[10px] uppercase tracking-[0.18em] text-zinc-500">1 · Pay by UPI</p>
          {depositUpi ? (
            <div className="flex flex-wrap items-center gap-2">
              <code className="min-w-0 flex-1 basis-full truncate rounded-lg bg-black/30 px-3 py-2 font-tech text-[13px] text-accent sm:basis-0">{depositUpi}</code>
              <button
                onClick={copyUpi}
                className="shrink-0 rounded-full border border-white/10 px-3 py-1.5 font-tech text-[9.5px] uppercase tracking-[0.14em] text-zinc-300"
              >
                {copied ? "Copied" : "Copy"}
              </button>
              <a
                href={`upi://pay?pa=${encodeURIComponent(depositUpi)}&pn=KMR%20eSports${amountPaise() ? `&am=${(amountPaise() / 100).toFixed(2)}` : ""}&cu=INR`}
                className="shrink-0 rounded-full bg-white/[0.08] px-3 py-1.5 font-tech text-[9.5px] uppercase tracking-[0.14em] text-white"
              >
                Open UPI app
              </a>
            </div>
          ) : (
            <p className="text-[12.5px] text-zinc-400">
              Deposits are disabled until the KMR UPI ID is configured (NEXT_PUBLIC_DEPOSIT_UPI).
            </p>
          )}
          <p className="font-tech text-[10px] uppercase tracking-[0.18em] text-zinc-500">2 · Enter amount + reference</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              className="input !py-2.5 text-[13px] sm:w-32"
              placeholder="₹ Amount"
              inputMode="decimal"
              value={amount}
              onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
            />
            <input
              className="input !py-2.5 text-[13px]"
              placeholder="UTR / transaction reference"
              value={utr}
              onChange={(e) => setUtr(e.target.value)}
              autoCapitalize="characters"
              autoCorrect="off"
            />
          </div>
          <button
            onClick={deposit}
            disabled={busy || !depositUpi}
            className="btn-accent inline-flex items-center gap-1.5 rounded-full px-5 py-2.5 font-tech text-[11px] font-bold uppercase tracking-[0.14em] disabled:opacity-50"
          >
            {busy ? <Loader2 size={13} className="animate-spin" /> : <ArrowDownLeft size={13} />}
            Submit deposit
          </button>
        </div>
      )}

      {tab === "withdraw" && (
        <div className="mt-5 space-y-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
          <p className="text-[12.5px] text-zinc-400">
            The full balance is paid out to your UPI ID and settled within 24 hours.
            Minimum withdrawal is {formatINR(MIN_WITHDRAW_PAISE)}.
          </p>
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
            Withdraw {formatINR(balance)}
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
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  CheckCircle2, ChevronRight, Loader2, Lock, ShieldCheck, X, Zap,
} from "lucide-react";
import { formatINR } from "@/lib/format";

type Step = "idle" | "form" | "success" | "error";

export default function RegisterPanel({
  tournamentId,
  slug,
  title,
  entryFee,
  isLoggedIn,
  alreadyRegistered,
  isFull,
  status,
  roomId,
  roomPassword,
  roomRevealAtMs = null,
  walletBalance = 0,
}: {
  tournamentId: string;
  slug: string;
  title: string;
  entryFee: number;
  isLoggedIn: boolean;
  alreadyRegistered: boolean;
  isFull: boolean;
  status: string;
  roomId: string | null;
  roomPassword: string | null;
  /** Set while the credentials exist but are still locked (before T-5): shows the unlock countdown. */
  roomRevealAtMs?: number | null;
  /** KMR wallet balance (entry fees are paid from it). */
  walletBalance?: number;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>("idle");
  const [ign, setIgn] = useState("");
  const [teamName, setTeamName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const closed = status !== "UPCOMING" && status !== "LIVE";

  async function submit() {
    setError("");
    if (ign.trim().length < 2) {
      setError("Enter your in-game name (IGN).");
      return;
    }
    setBusy(true);
    try {
      if (entryFee === 0) {
        const res = await fetch(`/api/tournaments/${tournamentId}/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ign: ign.trim(), teamName: teamName.trim() || null }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Registration failed");
      } else {
        // Debits the wallet and books the slot in one transaction.
        const res = await fetch("/api/payments/order", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ tournamentId, ign: ign.trim(), teamName: teamName.trim() || null }),
        });
        const order = await res.json();
        if (!res.ok) throw new Error(order.error || "Could not complete payment");
      }
      setStep("success");
      setTimeout(() => router.refresh(), 1200);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setStep("error");
    } finally {
      setBusy(false);
    }
  }

  /* ---------- CTAs ---------- */
  if (alreadyRegistered) {
    return (
      <div className="card space-y-4 p-6">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-full bg-accent-soft text-accent">
            <CheckCircle2 size={18} />
          </span>
          <div>
            <p className="font-display text-[14px] font-bold text-white">You&apos;re registered</p>
            <p className="text-[12px] text-zinc-500">Your slot is locked in.</p>
          </div>
        </div>
        {roomId && (
          <div className="rounded-xl border border-white/10 bg-black/30 p-4">
            <p className="mb-2 flex items-center gap-1.5 font-tech text-[10px] uppercase tracking-[0.2em] text-zinc-500">
              <Lock size={11} /> Room credentials
            </p>
            <div className="flex items-center justify-between font-tech text-sm">
              <span className="text-zinc-400">ID</span>
              <span className="font-bold text-accent">{roomId}</span>
            </div>
            {roomPassword && (
              <div className="mt-1.5 flex items-center justify-between font-tech text-sm">
                <span className="text-zinc-400">Password</span>
                <span className="font-bold text-accent">{roomPassword}</span>
              </div>
            )}
          </div>
        )}
        {!roomId && roomRevealAtMs !== null && <LobbyCountdown revealAtMs={roomRevealAtMs} />}
        <Link
          href="/dashboard"
          className="btn-ghost block rounded-full py-3.5 text-center font-tech text-[12px] font-bold uppercase tracking-[0.16em] text-zinc-200"
        >
          Open my dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="card p-6">
      <div className="flex items-end justify-between">
        <div>
          <p className="font-tech text-[10px] uppercase tracking-[0.2em] text-zinc-500">Entry fee</p>
          <p className="font-display text-3xl font-bold text-white">
            {entryFee === 0 ? "FREE" : formatINR(entryFee)}
          </p>
        </div>
        {entryFee > 0 && (
          <p className="flex items-center gap-1.5 pb-1 font-tech text-[10px] uppercase tracking-[0.14em] text-zinc-500">
            <ShieldCheck size={13} className="text-accent" /> Escrow secured
          </p>
        )}
      </div>

      {!isLoggedIn ? (
        <Link
          href={`/login?next=/tournaments/${slug}`}
          className="btn-accent mt-5 block rounded-full py-4 text-center font-tech text-[13px] font-bold uppercase tracking-[0.16em]"
        >
          Log in to register
        </Link>
      ) : closed ? (
        <button disabled className="mt-5 w-full cursor-not-allowed rounded-full bg-white/[0.07] py-4 font-tech text-[13px] font-bold uppercase tracking-[0.16em] text-zinc-500">
          Registrations closed
        </button>
      ) : isFull ? (
        <button disabled className="mt-5 w-full cursor-not-allowed rounded-full bg-white/[0.07] py-4 font-tech text-[13px] font-bold uppercase tracking-[0.16em] text-zinc-500">
          Lobby full
        </button>
      ) : (
        <button
          onClick={() => setStep("form")}
          className="btn-accent mt-5 flex w-full items-center justify-center gap-2 rounded-full py-4 font-tech text-[13px] font-bold uppercase tracking-[0.16em]"
        >
          <Zap size={15} /> {entryFee === 0 ? "Claim free slot" : "Register & pay"}
        </button>
      )}
      <p className="mt-3.5 text-center text-[11.5px] text-zinc-600">
        Instant confirmation · Room drops 15 min before start
      </p>

      {/* ---------- modal ---------- */}
      <AnimatePresence>
        {(step === "form" || step === "success" || step === "error") && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
            onClick={() => !busy && setStep("idle")}
          >
            <motion.div
              initial={{ opacity: 0, y: 32, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 24, scale: 0.97 }}
              transition={{ type: "spring", stiffness: 320, damping: 28 }}
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-void-850 shadow-2xl"
            >
              {/* header */}
              <div className="flex items-center justify-between border-b border-white/[0.07] px-6 py-4">
                <div>
                  <p className="font-tech text-[10px] uppercase tracking-[0.24em] text-accent">KMR checkout</p>
                  <p className="mt-0.5 line-clamp-1 font-display text-[13px] font-bold text-white">{title}</p>
                </div>
                <button onClick={() => setStep("idle")} className="rounded-full p-2 text-zinc-500 hover:bg-white/5 hover:text-white">
                  <X size={16} />
                </button>
              </div>

              <div className="p-6">
                {step === "form" && (
                  <div className="space-y-5">
                    <div>
                      <label className="mb-2 block font-tech text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
                        In-game name (IGN) *
                      </label>
                      <input className="input" placeholder="e.g. ShadowStrike" value={ign} onChange={(e) => setIgn(e.target.value)} maxLength={30} />
                    </div>
                    <div>
                      <label className="mb-2 block font-tech text-[11px] font-semibold uppercase tracking-[0.18em] text-zinc-400">
                        Team / clan name <span className="text-zinc-600">(optional)</span>
                      </label>
                      <input className="input" placeholder="e.g. Vortex Esports" value={teamName} onChange={(e) => setTeamName(e.target.value)} maxLength={40} />
                    </div>
                    <div className="space-y-2 rounded-xl border border-white/[0.08] bg-white/[0.03] px-4 py-3.5">
                      <div className="flex items-center justify-between">
                        <span className="font-tech text-[12px] uppercase tracking-[0.14em] text-zinc-400">Total</span>
                        <span className="font-display text-lg font-bold text-accent">{entryFee === 0 ? "FREE" : formatINR(entryFee)}</span>
                      </div>
                      {entryFee > 0 && (
                        <div className="flex items-center justify-between border-t border-white/[0.07] pt-2">
                          <span className="font-tech text-[11px] uppercase tracking-[0.14em] text-zinc-500">Wallet balance</span>
                          <span className={`font-tech text-[12px] font-bold ${walletBalance >= entryFee ? "text-emerald-300" : "text-red-400"}`}>
                            {formatINR(walletBalance)}
                          </span>
                        </div>
                      )}
                    </div>
                    {entryFee > 0 && walletBalance < entryFee && (
                      <p className="text-[12.5px] text-zinc-400">
                        Not enough balance.{" "}
                        <Link href="/dashboard" className="font-semibold text-accent hover:underline">
                          Add money to your wallet
                        </Link>{" "}
                        and come back.
                      </p>
                    )}
                    {error && <p className="text-[13px] font-medium text-red-400">{error}</p>}
                    <button
                      onClick={submit}
                      disabled={busy}
                      className="btn-accent flex w-full items-center justify-center gap-2 rounded-full py-4 font-tech text-[13px] font-bold uppercase tracking-[0.16em] disabled:opacity-60"
                    >
                      {busy ? <Loader2 size={16} className="animate-spin" /> : <ChevronRight size={16} />}
                      {entryFee === 0 ? "Confirm registration" : `Pay ${formatINR(entryFee)} from wallet`}
                    </button>
                  </div>
                )}

                {step === "success" && (
                  <div className="flex flex-col items-center gap-4 py-8 text-center">
                    <motion.span
                      initial={{ scale: 0.4, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      transition={{ type: "spring", stiffness: 260, damping: 14 }}
                      className="grid h-16 w-16 place-items-center rounded-full bg-accent-soft text-accent"
                    >
                      <CheckCircle2 size={30} />
                    </motion.span>
                    <p className="font-display text-lg font-bold text-white">Slot confirmed</p>
                    <p className="max-w-xs text-[13px] leading-relaxed text-zinc-500">
                      GG! Your registration is locked in. Room credentials will appear on the
                      tournament page and your dashboard before start.
                    </p>
                  </div>
                )}

                {step === "error" && (
                  <div className="flex flex-col items-center gap-4 py-8 text-center">
                    <span className="grid h-16 w-16 place-items-center rounded-full bg-red-500/15 text-red-400">
                      <X size={28} />
                    </span>
                    <p className="font-display text-lg font-bold text-white">Payment didn&apos;t go through</p>
                    <p className="max-w-xs text-[13px] text-zinc-500">{error || "Your money is safe — nothing was charged."}</p>
                    <button
                      onClick={() => setStep("form")}
                      className="btn-ghost mt-1 rounded-full px-7 py-3 font-tech text-[12px] font-bold uppercase tracking-[0.16em] text-zinc-200"
                    >
                      Try again
                    </button>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

/**
 * Locked state of the room box: the credentials exist server-side but stay
 * hidden until T-5. Ticks down to the reveal instant, then asks the server
 * for a fresh render — which now passes the real roomId/password through.
 */
function LobbyCountdown({ revealAtMs }: { revealAtMs: number }) {
  const router = useRouter();
  const [left, setLeft] = useState(() => revealAtMs - Date.now());
  const refreshed = useRef(false);

  useEffect(() => {
    const tick = setInterval(() => setLeft(revealAtMs - Date.now()), 1000);
    return () => clearInterval(tick);
  }, [revealAtMs]);

  useEffect(() => {
    if (left <= 0 && !refreshed.current) {
      refreshed.current = true;
      router.refresh();
    }
  }, [left, router]);

  const secs = Math.max(0, Math.ceil(left / 1000));
  const d = Math.floor(secs / 86400);
  const h = Math.floor(secs / 3600) % 24;
  const m = Math.floor(secs / 60) % 60;
  const ss = String(secs % 60).padStart(2, "0");
  // Long waits (a delayed tournament) read in days/hours, then hours/minutes,
  // and only the final hour ticks in mm:ss - never "12000 minutes".
  const label =
    d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${String(m).padStart(2, "0")}m` : `${String(m).padStart(2, "0")}:${ss}`;

  return (
    <div className="rounded-xl border border-white/10 bg-black/30 p-4">
      <p className="mb-2 flex items-center gap-1.5 font-tech text-[10px] uppercase tracking-[0.2em] text-zinc-500">
        <Lock size={11} /> Room credentials
      </p>
      <div className="flex items-center justify-between font-tech text-sm">
        <span className="text-zinc-400">Unlocks in</span>
        <span className="font-bold tabular-nums text-accent">{label}</span>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-zinc-500">
        Room ID and password appear here at the 5-minute mark — no early scouting.
      </p>
    </div>
  );
}

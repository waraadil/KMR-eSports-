"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2, X } from "lucide-react";
import { formatINR } from "@/lib/format";
import {
  DEPOSIT_UPI,
  UPI_APPS,
  depositRemark,
  newRemarkRef,
  upiPaymentUri,
} from "@/lib/deposit";

/**
 * "Add money" popup: choose a UPI app, pay the pre-filled intent (payee,
 * amount, remark), then submit the UTR for admin verification.
 */
export default function AddMoneyModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [amount, setAmount] = useState("");
  const [ref] = useState(newRemarkRef);
  const [utr, setUtr] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [copied, setCopied] = useState<"" | "upi" | "remark">("");

  const amountPaise = Math.round(parseFloat(amount || "0") * 100);
  const validAmount = amountPaise >= 100;
  const remark = depositRemark(amountPaise, ref);

  async function copy(what: "upi" | "remark", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 1500);
    } catch {
      /* clipboard blocked */
    }
  }

  async function submit() {
    setError("");
    if (!validAmount) {
      setError("Enter the amount you paid.");
      return;
    }
    if (!/^[a-zA-Z0-9]{6,40}$/.test(utr.trim())) {
      setError("Enter the UTR / transaction reference from your payment app.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/wallet/deposit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ amountPaise, utr: utr.trim(), remark }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Deposit failed");
      setDone(true);
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Deposit failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-money-title"
      className="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        className="card max-h-[90vh] w-full max-w-md overflow-y-auto p-6"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">KMR wallet</p>
            <h2 id="add-money-title" className="mt-1 font-display text-2xl font-bold text-white">
              Add money
            </h2>
          </div>
          <button
            onClick={onClose}
            aria-label="Close"
            className="grid h-9 w-9 place-items-center rounded-full border border-white/10 text-zinc-400 hover:text-white"
          >
            <X size={15} />
          </button>
        </div>

        {done ? (
          <div className="mt-6 space-y-4">
            <p className="flex items-center gap-2 text-[14px] font-semibold text-emerald-400">
              <Check size={16} /> Deposit submitted
            </p>
            <p className="text-[13px] text-zinc-400">
              {formatINR(amountPaise)} is pending verification. Your wallet is credited once an admin
              confirms the payment. You&apos;ll get a notification.
            </p>
            <button
              onClick={onClose}
              className="btn-accent rounded-full px-5 py-3 font-tech text-[12px] font-bold uppercase tracking-[0.14em]"
            >
              Done
            </button>
          </div>
        ) : (
          <>
            <label className="mt-5 block">
              <span className="mb-1.5 block font-tech text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                Amount (₹)
              </span>
              <input
                className="input text-[15px]"
                placeholder="500"
                inputMode="decimal"
                value={amount}
                onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))}
                autoFocus
              />
            </label>

            <div className="mt-5 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4">
              <p className="font-tech text-[9.5px] uppercase tracking-[0.18em] text-zinc-500">
                Pay to
              </p>
              <div className="mt-2 space-y-2 text-[13px]">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">UPI ID</span>
                  <span className="flex min-w-0 items-center gap-2">
                    <code className="truncate font-tech text-accent">{DEPOSIT_UPI}</code>
                    <button
                      type="button"
                      onClick={() => copy("upi", DEPOSIT_UPI)}
                      aria-label="Copy UPI ID"
                      className="shrink-0 text-zinc-500 hover:text-white"
                    >
                      {copied === "upi" ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Name</span>
                  <span className="text-zinc-200">KMR eSports</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-500">Amount</span>
                  <span className="font-semibold text-white">
                    {validAmount ? formatINR(amountPaise) : "—"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="shrink-0 text-zinc-500">Remark</span>
                  <span className="flex min-w-0 items-center gap-2">
                    <code className="truncate font-tech text-[12px] text-zinc-200">
                      {validAmount ? remark : "KMRI(amount)#REF"}
                    </code>
                    <button
                      type="button"
                      onClick={() => copy("remark", remark)}
                      disabled={!validAmount}
                      aria-label="Copy remark"
                      className="shrink-0 text-zinc-500 hover:text-white disabled:opacity-40"
                    >
                      {copied === "remark" ? <Check size={12} /> : <Copy size={12} />}
                    </button>
                  </span>
                </div>
              </div>
              <p className="mt-3 text-[11px] leading-relaxed text-zinc-500">
                Pay exactly this amount with the remark included, so the deposit can be matched.
              </p>
            </div>

            <p className="mt-5 font-tech text-[10px] uppercase tracking-[0.16em] text-zinc-500">
              Select a UPI app
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {UPI_APPS.map((app) => (
                <a
                  key={app.id}
                  href={upiPaymentUri({ app: app.id, amountPaise, remark })}
                  onClick={(e) => {
                    if (!validAmount) e.preventDefault();
                  }}
                  aria-disabled={!validAmount}
                  className={`flex items-center gap-2.5 rounded-xl border px-3 py-3 text-[12.5px] font-semibold transition-colors ${
                    validAmount
                      ? "border-white/[0.1] bg-white/[0.04] text-zinc-200 hover:border-white/25 hover:text-white"
                      : "pointer-events-none border-white/[0.05] text-zinc-600"
                  }`}
                >
                  <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/[0.08] font-display text-[11px] font-bold text-accent">
                    {app.id === "gpay" ? "G" : app.id === "phonepe" ? "P" : app.id === "paytm" ? "P" : "₹"}
                  </span>
                  {app.label}
                </a>
              ))}
            </div>

            <div className="mt-5 border-t border-white/[0.08] pt-4">
              <p className="font-tech text-[10px] uppercase tracking-[0.16em] text-zinc-500">
                Already paid? Enter the reference
              </p>
              <input
                className="input mt-2 text-[13px]"
                placeholder="UTR / transaction reference"
                value={utr}
                onChange={(e) => setUtr(e.target.value)}
                autoCapitalize="characters"
                autoCorrect="off"
              />
              {error && <p className="mt-2 text-[12px] font-medium text-red-400">{error}</p>}
              <button
                onClick={submit}
                disabled={busy}
                className="btn-accent mt-3 inline-flex items-center gap-1.5 rounded-full px-5 py-3 font-tech text-[11px] font-bold uppercase tracking-[0.14em] disabled:opacity-60"
              >
                {busy ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                I&apos;ve paid
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

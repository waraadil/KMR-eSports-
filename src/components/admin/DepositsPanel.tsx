"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, X } from "lucide-react";
import Avatar from "@/components/site/Avatar";
import { formatINR, formatDateTime } from "@/lib/format";

export type DepositRow = {
  id: string;
  amount: number;
  utr: string;
  remark: string;
  status: "PENDING" | "APPROVED" | "REJECTED";
  created_at: string;
  username: string;
  email: string;
  avatar_color: string | null;
  avatar: string | null;
};

export default function DepositsPanel({ deposits }: { deposits: DepositRow[] }) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function settle(id: string, action: "APPROVED" | "REJECTED") {
    setBusyId(id);
    setError("");
    try {
      const res = await fetch("/api/admin/deposits", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusyId(null);
    }
  }

  if (deposits.length === 0) {
    return <p className="mt-5 text-[13px] text-zinc-500">No deposit requests yet.</p>;
  }

  return (
    <div className="mt-5 space-y-3">
      {error && <p className="text-[13px] font-medium text-red-400">{error}</p>}
      {deposits.map((d) => (
        <div key={d.id} className="rounded-xl border border-white/[0.07] bg-white/[0.02] px-5 py-4">
          <div className="flex flex-wrap items-start justify-between gap-x-3 gap-y-2">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <Avatar username={d.username} color={d.avatar_color} avatar={d.avatar} size={30} />
              <div className="min-w-0">
                <p className="truncate text-[13.5px] font-semibold text-white">
                  {d.username} <span className="font-normal text-zinc-500">· {d.email}</span>
                </p>
                <p className="mt-0.5 font-tech text-[12px] text-accent">UTR {d.utr}</p>
                {d.remark && <p className="mt-0.5 truncate font-tech text-[11px] text-zinc-400">Remark {d.remark}</p>}
                <p className="mt-0.5 text-[11px] text-zinc-500">{formatDateTime(d.created_at)}</p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2.5">
              <p className="font-display text-[16px] font-bold text-white">{formatINR(d.amount)}</p>
              {d.status !== "PENDING" && (
                <span
                  className={`rounded-full px-3 py-1 font-tech text-[10px] font-bold uppercase tracking-[0.14em] ${
                    d.status === "APPROVED" ? "bg-emerald-400/15 text-emerald-300" : "bg-red-500/15 text-red-400"
                  }`}
                >
                  {d.status}
                </span>
              )}
            </div>
          </div>
          {d.status === "PENDING" && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                onClick={() => settle(d.id, "APPROVED")}
                disabled={busyId === d.id}
                className="btn-accent inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-tech text-[10px] font-bold uppercase tracking-[0.14em] disabled:opacity-60"
              >
                {busyId === d.id ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                Credit wallet
              </button>
              <button
                onClick={() => settle(d.id, "REJECTED")}
                disabled={busyId === d.id}
                className="btn-ghost inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-tech text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-300 disabled:opacity-60"
              >
                <X size={12} /> Reject
              </button>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

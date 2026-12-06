"use client";

import { useState } from "react";
import Avatar from "@/components/site/Avatar";
import { useRouter } from "next/navigation";
import { Loader2, Search, ShieldCheck, UserRound } from "lucide-react";

export type AdminUserRow = {
  id: string;
  username: string;
  email: string;
  role: "PLAYER" | "ORGANIZER" | "ADMIN";
  avatar_color: string;
  avatar: string | null;
  created_at: string;
};

/**
 * Admin-only role manager: promote players to organizer (or demote back)
 * against POST /api/admin/users/[id]/role. The change is live on the target's
 * next request — getSession() re-reads the role from the DB.
 */
export default function RoleManagerPanel({
  users,
  selfId,
}: {
  users: AdminUserRow[];
  selfId: string;
}) {
  const router = useRouter();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");

  async function setRole(id: string, role: "PLAYER" | "ORGANIZER") {
    setBusyId(id);
    setError("");
    try {
      const res = await fetch(`/api/admin/users/${id}/role`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || "Failed to change role");
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to change role");
    } finally {
      setBusyId(null);
    }
  }

  const q = query.trim().toLowerCase();
  const filtered = q
    ? users.filter((u) => u.username.toLowerCase().includes(q) || u.email.toLowerCase().includes(q))
    : users;

  return (
    <div className="mt-5">
      <div className="relative">
        <Search
          size={14}
          className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500"
        />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search username or email…"
          className="w-full rounded-xl border border-white/[0.08] bg-white/[0.03] py-3 pl-10 pr-4 text-[13px] text-white placeholder-zinc-500 outline-none transition-colors focus:border-accent/40"
        />
      </div>

      {error && <p className="mt-3 text-[13px] font-medium text-red-400">{error}</p>}

      <div className="mt-3 space-y-2">
        {filtered.map((u) => (
          <div
            key={u.id}
            className="flex flex-wrap items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-5 py-3.5"
          >
            <Avatar username={u.username} color={u.avatar_color} avatar={u.avatar} size={30} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13.5px] font-semibold text-white">
                {u.username} <span className="font-normal text-zinc-500">· {u.email}</span>
              </p>
              <span
                className={`mt-1 inline-block rounded-full px-2.5 py-0.5 font-tech text-[9.5px] font-bold uppercase tracking-[0.14em] ${
                  u.role === "ADMIN"
                    ? "bg-accent-soft text-accent"
                    : u.role === "ORGANIZER"
                      ? "bg-sky-400/15 text-sky-300"
                      : "bg-white/[0.06] text-zinc-400"
                }`}
              >
                {u.role === "ORGANIZER" && <ShieldCheck size={9} className="mr-1 inline" />}
                {u.role === "PLAYER" && <UserRound size={9} className="mr-1 inline" />}
                {u.role}
              </span>
            </div>
            {u.role !== "ADMIN" && u.id !== selfId && (
              <button
                onClick={() => setRole(u.id, u.role === "ORGANIZER" ? "PLAYER" : "ORGANIZER")}
                disabled={busyId === u.id}
                className="btn-ghost inline-flex w-full shrink-0 items-center justify-center gap-1.5 rounded-full px-4 py-2 font-tech text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-300 disabled:opacity-60 sm:w-auto"
              >
                {busyId === u.id ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : u.role === "ORGANIZER" ? (
                  <UserRound size={12} />
                ) : (
                  <ShieldCheck size={12} />
                )}
                {u.role === "ORGANIZER" ? "Demote to player" : "Make organizer"}
              </button>
            )}
          </div>
        ))}
        {filtered.length === 0 && (
          <p className="py-3 text-[13px] text-zinc-500">No users match that search.</p>
        )}
      </div>
    </div>
  );
}

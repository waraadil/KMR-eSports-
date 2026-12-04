"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Megaphone, Save } from "lucide-react";
import { lobbyPhase, lobbyRevealAtMs, LOBBY_PUBLISH_WINDOW_MS } from "@/lib/lobby";

function fmtClock(ms: number): string {
  const secs = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(secs / 3600);
  const m = String(Math.floor((secs % 3600) / 60)).padStart(2, "0");
  const s = String(secs % 60).padStart(2, "0");
  return h > 0 ? `${h}:${m}:${s}` : `${m}:${s}`;
}

export default function RoomControl({
  tournamentId,
  initialRoomId,
  initialRoomPassword,
  initialStreamUrl,
  registrantCount,
  locked,
  startsAtMs,
}: {
  tournamentId: string;
  initialRoomId: string | null;
  initialRoomPassword: string | null;
  initialStreamUrl: string | null;
  registrantCount: number;
  locked: boolean;
  /** Epoch ms of the tournament start — drives the 20-min publish gate hint. */
  startsAtMs: number | null;
}) {
  const router = useRouter();
  const [roomId, setRoomId] = useState(initialRoomId ?? "");
  const [roomPassword, setRoomPassword] = useState(initialRoomPassword ?? "");
  const [streamUrl, setStreamUrl] = useState(initialStreamUrl ?? "");
  const [busy, setBusy] = useState<"save" | "publish" | null>(null);
  const [msg, setMsg] = useState("");
  const [now, setNow] = useState(() => Date.now());

  // Live clock so the "unlocks in …" hint counts down without a full refresh.
  useEffect(() => {
    if (startsAtMs == null || !Number.isFinite(startsAtMs)) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [startsAtMs]);

  const validStart = startsAtMs != null && Number.isFinite(startsAtMs);
  const phase = validStart ? lobbyPhase(startsAtMs!, now) : "reveal";
  // Mirrors the API gate: a save is blocked only when it would actually
  // WRITE credentials (non-empty room ID) before the window opens — stream
  // edits and clearing the room stay possible.
  const credsDirty =
    roomId.trim() !== (initialRoomId ?? "").trim() ||
    roomPassword.trim() !== (initialRoomPassword ?? "").trim();
  const saveBlocked = phase === "too_early" && credsDirty && Boolean(roomId.trim());
  const publishBlocked = phase === "too_early";

  async function submit(notify: boolean) {
    setMsg("");
    if (notify && !roomId.trim()) {
      setMsg("Set a room ID before publishing the lobby.");
      return;
    }
    if (streamUrl.trim() && !/^https?:\/\/.+/.test(streamUrl.trim())) {
      setMsg("Stream link must start with http:// or https://");
      return;
    }
    if (
      notify &&
      !window.confirm(
        phase === "countdown"
          ? `Send the lobby countdown to ${registrantCount} registered player${registrantCount === 1 ? "" : "s"}? Room ID and password reveal automatically at the 5-minute mark.`
          : `Publish the lobby and notify ${registrantCount} registered player${registrantCount === 1 ? "" : "s"}?`
      )
    ) {
      return;
    }
    setBusy(notify ? "publish" : "save");
    try {
      const res = await fetch(`/api/tournaments/${tournamentId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomId: roomId.trim() || null,
          roomPassword: roomPassword.trim() || null,
          streamUrl: streamUrl.trim() || null,
          ...(notify ? { notifyRoom: true } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save");
      setMsg(
        notify
          ? phase === "countdown"
            ? `Countdown sent to ${registrantCount} player${registrantCount === 1 ? "" : "s"} — credentials reveal at the 5-minute mark.`
            : `Lobby published — ${registrantCount} player${registrantCount === 1 ? "" : "s"} notified.`
          : phase === "too_early"
            ? "Saved. Room details stay hidden from players until 5 minutes before start."
            : "Saved. Registered players now see these details on the tournament page."
      );
      router.refresh();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Failed to save");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <label className="mb-1.5 block font-tech text-[10px] uppercase tracking-[0.16em] text-zinc-500">
          Room ID
        </label>
        <input
          className="input !py-2.5 font-tech text-[13px]"
          placeholder="e.g. 58234190"
          value={roomId}
          onChange={(e) => setRoomId(e.target.value)}
          maxLength={80}
          disabled={locked}
        />
      </div>
      <div>
        <label className="mb-1.5 block font-tech text-[10px] uppercase tracking-[0.16em] text-zinc-500">
          Room password
        </label>
        <input
          className="input !py-2.5 font-tech text-[13px]"
          placeholder="e.g. kmr123"
          value={roomPassword}
          onChange={(e) => setRoomPassword(e.target.value)}
          maxLength={80}
          disabled={locked}
        />
      </div>
      <div>
        <label className="mb-1.5 block font-tech text-[10px] uppercase tracking-[0.16em] text-zinc-500">
          Stream link (optional)
        </label>
        <input
          className="input !py-2.5 font-tech text-[13px]"
          placeholder="https://youtube.com/…"
          value={streamUrl}
          onChange={(e) => setStreamUrl(e.target.value)}
          maxLength={300}
          disabled={locked}
        />
      </div>

      {validStart && phase === "too_early" && (
        <p className="rounded-lg border border-white/10 bg-black/30 px-3 py-2 font-tech text-[11px] leading-relaxed text-zinc-400">
          Room details and lobby pushes unlock in{" "}
          <span className="font-bold tabular-nums text-accent">
            {fmtClock(startsAtMs! - LOBBY_PUBLISH_WINDOW_MS - now)}
          </span>{" "}
          — 20 minutes before the tournament starts.
        </p>
      )}
      {validStart && phase === "countdown" && (
        <p className="rounded-lg border border-accent/25 bg-accent-soft/30 px-3 py-2 font-tech text-[11px] leading-relaxed text-accent">
          Publish window open — players now get a countdown. Credentials reveal in{" "}
          <span className="font-bold tabular-nums">
            {fmtClock(lobbyRevealAtMs(startsAtMs!) - now)}
          </span>{" "}
          (5 minutes before start).
        </p>
      )}

      {initialRoomId && (
        <p className="rounded-lg border border-accent/25 bg-accent-soft/30 px-3 py-2 font-tech text-[11px] text-accent">
          {phase === "reveal" ? "Live now" : "Set"}: ID {initialRoomId}
          {initialRoomPassword ? ` · Pass ${initialRoomPassword}` : ""} —{" "}
          {phase === "reveal"
            ? "visible to registered players on the tournament page"
            : "players see it at the 5-minute mark"}
        </p>
      )}

      {!locked && (
        <div className="flex flex-col gap-2 pt-1">
          <button
            onClick={() => submit(false)}
            disabled={busy !== null || saveBlocked}
            className="btn-ghost inline-flex items-center justify-center gap-2 rounded-full py-2.5 font-tech text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-200 disabled:opacity-60"
          >
            {busy === "save" ? <Loader2 size={13} className="animate-spin" /> : <Save size={13} />}
            Save quietly
          </button>
          <button
            onClick={() => submit(true)}
            disabled={busy !== null || publishBlocked}
            className="btn-accent inline-flex items-center justify-center gap-2 rounded-full py-2.5 font-tech text-[11px] font-bold uppercase tracking-[0.14em] disabled:opacity-60"
          >
            {busy === "publish" ? <Loader2 size={13} className="animate-spin" /> : <Megaphone size={13} />}
            Publish &amp; notify players
          </button>
          {publishBlocked && (
            <p className="text-[11px] text-zinc-500">
              Publishing opens 20 minutes before start — stream edits can still be saved.
            </p>
          )}
        </div>
      )}
      {locked && (
        <p className="text-[12px] text-zinc-500">Tournament is completed — credentials are locked.</p>
      )}
      {msg && <p className="text-[12px] font-medium text-zinc-400">{msg}</p>}
    </div>
  );
}

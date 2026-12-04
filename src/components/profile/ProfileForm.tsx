"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { initialOf } from "@/lib/format";
import type { SafeUser } from "@/lib/auth";

const AVATAR_MAX = 512 * 1024;

export default function ProfileForm({ user }: { user: SafeUser }) {
  const router = useRouter();
  const fileRef = useRef<HTMLInputElement>(null);
  const [username, setUsername] = useState(user.username);
  const [bio, setBio] = useState(user.bio ?? "");
  const [avatarColor, setAvatarColor] = useState(user.avatar_color || "#d8ff3e");
  const [avatar, setAvatar] = useState<string | null>(user.avatar ?? null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { setErr("Pick an image."); return; }
    const reader = new FileReader();
    reader.onload = () => {
      const data = String(reader.result || "");
      if (data.length > AVATAR_MAX) { setErr("Image too large (max ~512KB)."); return; }
      setErr("");
      setAvatar(data);
    };
    reader.readAsDataURL(file);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setMsg(""); setErr("");
    try {
      const payload: Record<string, unknown> = { username, bio, avatar_color: avatarColor, avatar };
      if (currentPassword || newPassword) { payload.currentPassword = currentPassword; payload.newPassword = newPassword; }
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setMsg("Saved.");
      setCurrentPassword(""); setNewPassword("");
      router.refresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={save} className="card mt-8 max-w-xl space-y-5 p-6">
      <div className="flex items-center gap-4">
        <span className="grid h-16 w-16 place-items-center overflow-hidden rounded-full border border-white/10 font-display text-lg font-bold text-void-950" style={{ background: avatarColor }}>
          {avatar ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={avatar} alt={username} className="h-full w-full object-cover" />
          ) : (
            initialOf(username)
          )}
        </span>
        <div className="space-y-2">
          <input ref={fileRef} type="file" accept="image/*" onChange={onPickFile} className="block text-sm text-zinc-400 file:mr-3 file:rounded-full file:border-0 file:bg-white/10 file:px-3 file:py-1.5 file:text-white" />
          {avatar && (
            <button type="button" onClick={() => { setAvatar(null); if (fileRef.current) fileRef.current.value = ""; }} className="text-xs text-zinc-400 hover:text-white">
              Remove picture
            </button>
          )}
        </div>
      </div>

      <label className="block">
        <span className="mb-1.5 block font-tech text-[10px] uppercase tracking-[0.16em] text-zinc-500">Name / username</span>
        <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} maxLength={20} required />
      </label>

      <label className="block">
        <span className="mb-1.5 block font-tech text-[10px] uppercase tracking-[0.16em] text-zinc-500">Bio</span>
        <textarea className="input min-h-[80px]" value={bio} onChange={(e) => setBio(e.target.value)} maxLength={280} />
      </label>

      <label className="flex items-center gap-2">
        <span className="font-tech text-[10px] uppercase tracking-[0.16em] text-zinc-500">Color</span>
        <input type="color" value={avatarColor} onChange={(e) => setAvatarColor(e.target.value)} className="h-8 w-12 rounded" />
      </label>

      <div className="border-t border-white/10 pt-4">
        <p className="mb-3 font-tech text-[10px] uppercase tracking-[0.16em] text-zinc-500">Change password (optional)</p>
        <div className="space-y-3">
          <input type="password" className="input" placeholder="Current password" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} autoComplete="current-password" />
          <input type="password" className="input" placeholder="New password (min 8)" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} autoComplete="new-password" />
        </div>
      </div>

      {err && <p className="text-sm text-red-400">{err}</p>}
      {msg && <p className="text-sm text-emerald-400">{msg}</p>}
      <button type="submit" disabled={busy} className="btn-accent rounded-full px-5 py-2.5 font-tech text-[12px] font-bold uppercase tracking-[0.14em] disabled:opacity-50">
        {busy ? "Saving…" : "Save"}
      </button>
    </form>
  );
}

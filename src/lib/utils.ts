import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

/**
 * Sanitises a post-login redirect target: same-origin paths only
 * (`//evil.com` and absolute URLs are rejected). Used by the login form and
 * both legs of the Google OAuth flow.
 */
export function safeNextPath(raw: string | undefined | null, fallback = "/dashboard"): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") ? raw : fallback;
}

/** Palette for generated avatars — shared by password + Google sign-up. */
export const AVATAR_COLORS = [
  "#d8ff3e", "#fb7185", "#38bdf8", "#a78bfa", "#fbbf24", "#4ade80",
  "#f97316", "#e879f9", "#22d3ee", "#facc15", "#f87171", "#34d399",
];

export function randomAvatarColor(): string {
  return AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
}

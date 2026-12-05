"use client";

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";
import {
  APK_DOWNLOAD_URL,
  RELEASES_URL,
  compareVersions,
  latestRelease,
  releaseFor,
  releasesAfter,
} from "@/lib/app-release";

const SEEN_KEY = "kmr_app_seen_version";
const LATER_KEY = "kmr_app_update_later";

type Notice =
  | { kind: "update"; installed: string; changes: string[] }
  | { kind: "whats-new"; installed: string; changes: string[] };

/**
 * Native-shell only (no-op in the browser/PWA):
 * - installed APK older than the newest release → "Update available" with
 *   every change since the installed version + an APK download button
 *   (opens the system browser, which downloads and offers to install).
 * - just updated → "What's new" once per version (localStorage).
 */
export default function AppUpdateNotice() {
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;

    void App.getInfo()
      .then((info) => {
        if (cancelled) return;
        const installed = info.version || "0";
        const latest = latestRelease();

        if (compareVersions(latest.version, installed) > 0) {
          try {
            if (sessionStorage.getItem(LATER_KEY) === latest.version) return;
          } catch {
            /* storage blocked */
          }
          setNotice({
            kind: "update",
            installed,
            changes: releasesAfter(installed).flatMap((r) => r.changes),
          });
          return;
        }

        const current = releaseFor(installed);
        if (!current) return;
        try {
          if (localStorage.getItem(SEEN_KEY) === installed) return;
        } catch {
          /* storage blocked */
        }
        setNotice({ kind: "whats-new", installed, changes: current.changes });
      })
      .catch(() => {
        /* App plugin unavailable */
      });

    return () => {
      cancelled = true;
    };
  }, []);

  function dismiss() {
    if (!notice) return;
    try {
      if (notice.kind === "update") sessionStorage.setItem(LATER_KEY, latestRelease().version);
      else localStorage.setItem(SEEN_KEY, notice.installed);
    } catch {
      /* storage blocked */
    }
    setNotice(null);
  }

  if (!notice) return null;

  const updating = notice.kind === "update";

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="app-notice-title"
      className="fixed inset-0 z-[90] grid place-items-center bg-black/70 p-5 backdrop-blur-sm"
    >
      <div className="card w-full max-w-md p-6">
        <p className="eyebrow mb-2">{updating ? "Update available" : "What's new"}</p>
        <h2 id="app-notice-title" className="font-display text-2xl font-bold text-white">
          KMR eSports {updating ? latestRelease().version : notice.installed}
        </h2>
        {updating && (
          <p className="mt-1 text-sm text-zinc-400">
            You have {notice.installed}. Download the latest APK to get everything below.
          </p>
        )}
        <ul className="mt-4 max-h-[45vh] space-y-1.5 overflow-y-auto text-sm text-zinc-300">
          {notice.changes.map((c) => (
            <li key={c} className="flex gap-2">
              <span className="text-accent">•</span>
              {c}
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row-reverse">
          {updating ? (
            <>
              <a
                href={APK_DOWNLOAD_URL}
                target="_blank"
                rel="noopener noreferrer"
                onClick={dismiss}
                className="btn-accent rounded-full px-5 py-3 text-center font-tech text-[12px] font-bold uppercase tracking-[0.14em]"
              >
                Download update
              </a>
              <button
                onClick={dismiss}
                className="btn-ghost rounded-full px-5 py-3 font-tech text-[12px] font-bold uppercase tracking-[0.14em] text-zinc-300"
              >
                Later
              </button>
            </>
          ) : (
            <button
              onClick={dismiss}
              className="btn-accent rounded-full px-5 py-3 font-tech text-[12px] font-bold uppercase tracking-[0.14em]"
            >
              Got it
            </button>
          )}
        </div>
        {updating && (
          <a
            href={RELEASES_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 block text-center text-xs text-zinc-500 hover:text-white"
          >
            All releases on GitHub
          </a>
        )}
      </div>
    </div>
  );
}

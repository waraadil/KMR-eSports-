"use client";

import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";

/**
 * Branded intro (the premium splash) shown on full document loads — i.e.
 * every cold start of the app and first visit per browser session.
 *
 * The markup is server-rendered so it paints with the first HTML chunk, and
 * the CSS animation is what actually dismisses it, so it works even before JS
 * hydrates. JS only (a) records "seen this session" before first paint via an
 * inline script, (b) freezes the animation until `load` inside the native
 * shell (the system splash covers the page until then — see MainActivity) and
 * (c) removes the node after the animation.
 */
const SESSION_SCRIPT = `try{if(sessionStorage.getItem("kmr_intro")){document.documentElement.classList.add("no-intro")}else{sessionStorage.setItem("kmr_intro","1")}}catch(e){}`;

export default function AppIntro() {
  const [gone, setGone] = useState(false);
  const [hold, setHold] = useState(false);

  useEffect(() => {
    // Inline script already suppressed us for this session — drop the node.
    if (document.documentElement.classList.contains("no-intro")) {
      setGone(true);
      return;
    }

    let removeTimer = 0;
    const scheduleRemoval = () => {
      removeTimer = window.setTimeout(() => setGone(true), 1800);
    };

    // In the native shell the system splash covers the page until it has
    // finished loading, so freeze the intro until `load` — it then plays in
    // full right as the splash lifts instead of running unseen behind it.
    const needsHold =
      Capacitor.isNativePlatform() && document.readyState !== "complete";

    if (!needsHold) {
      scheduleRemoval();
      return () => window.clearTimeout(removeTimer);
    }

    setHold(true);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      setHold(false);
      scheduleRemoval();
      window.removeEventListener("load", release);
    };
    window.addEventListener("load", release);
    const safety = window.setTimeout(release, 4500); // load never fires
    return () => {
      window.removeEventListener("load", release);
      window.clearTimeout(safety);
      window.clearTimeout(removeTimer);
    };
  }, []);

  if (gone) return null;

  return (
    <>
      {/* Runs during HTML parse, before first paint: repeat loads in the same
          session are suppressed without a flash. CSP allows 'unsafe-inline'. */}
      <script dangerouslySetInnerHTML={{ __html: SESSION_SCRIPT }} />
      <div
        className={hold ? "app-intro is-hold" : "app-intro"}
        aria-hidden="true"
      >
        <div className="intro-stage">
          <div className="intro-halo" />
          {/* Brand mark: white rounded-K on the violet tile (same as Logo.tsx) */}
          <svg viewBox="0 0 100 100" className="intro-mark">
            <rect width="100" height="100" rx="22" fill="#6C4DF6" />
            <g fill="#FFFFFF">
              <rect x="24" y="23" width="24" height="54" rx="12" />
              <rect x="24" y="45" width="42" height="10" rx="5" />
              <rect x="52" y="23" width="24" height="19" rx="9.5" />
              <rect x="52" y="58" width="24" height="19" rx="9.5" />
            </g>
          </svg>
          <p className="intro-word font-display text-[26px] font-extrabold">
            KMR<span className="text-accent"> eSports</span>
          </p>
          <div className="intro-bar" />
        </div>
      </div>
    </>
  );
}

"use client";

import { useEffect, useState } from "react";

/**
 * Branded intro (the premium splash) shown on full document loads — i.e.
 * every cold start of the app and first visit per browser session.
 *
 * The markup is server-rendered so it paints with the first HTML chunk, and
 * the CSS animation is what actually dismisses it, so it works even before JS
 * hydrates. JS only (a) records "seen this session" before first paint via an
 * inline script and (b) removes the node after the animation.
 */
const SESSION_SCRIPT = `try{if(sessionStorage.getItem("kmr_intro")){document.documentElement.classList.add("no-intro")}else{sessionStorage.setItem("kmr_intro","1")}}catch(e){}`;

export default function AppIntro() {
  const [gone, setGone] = useState(false);

  useEffect(() => {
    // CSS hides the overlay at ~2.1s; remove the node a beat later.
    const t = window.setTimeout(() => setGone(true), 2600);
    return () => window.clearTimeout(t);
  }, []);

  if (gone) return null;

  return (
    <>
      {/* Runs during HTML parse, before first paint: repeat loads in the same
          session are suppressed without a flash. CSP allows 'unsafe-inline'. */}
      <script dangerouslySetInnerHTML={{ __html: SESSION_SCRIPT }} />
      <div className="app-intro" aria-hidden="true">
        <div className="intro-stage">
          <div className="intro-halo" />
          {/* Same hexagon-K geometry as Logo.tsx */}
          <svg viewBox="0 0 36 36" className="intro-mark">
            <path
              className="intro-hex"
              pathLength={100}
              d="M18 1.5 33 10v16L18 34.5 3 26V10L18 1.5Z"
            />
            <path
              className="intro-k"
              pathLength={100}
              d="M12 9v18M12 17.5 22 9M13.6 16.4 23 27"
            />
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

"use client";

import { useEffect } from "react";
import { Capacitor, registerPlugin } from "@capacitor/core";

type PushNative = {
  getToken(): Promise<{ token: string }>;
};
// Registered on every platform; only called when Capacitor.isNativePlatform().
const nativePush = registerPlugin<PushNative>("Push");

/** Ask the backend to stop sending to this device (never throws). */
function unbind(token: string): Promise<unknown> {
  return fetch("/api/devices", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token }),
  }).catch(() => undefined);
}

/**
 * Binds this device's FCM token to whichever account is signed in.
 *
 * Silent no-op on the plain web build, and a quiet 401 inside the shell when
 * nobody is signed in — the server is the one that decides, we just keep
 * asking on every launch so a login always ends up registered (both login
 * paths finish with a hard navigation, which remounts this component).
 *
 * Nothing rendered.
 */
export default function DeviceRegistrar() {
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let cancelled = false;

    (async () => {
      try {
        const { token } = await nativePush.getToken();
        if (cancelled || !token) return;
        await fetch("/api/devices", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ token, platform: "android" }),
        });
      } catch {
        // No Play services / token unavailable: push simply stays off.
      }
    })();

    // The Navbar logs out through a plain HTML <form>, so the web app gets no
    // callback. Intercept it: unbind first (a signed-out device must stop
    // receiving that account's alerts), then let the form go through.
    const onLogout = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      if (form.getAttribute("action") !== "/api/auth/logout") return;
      event.preventDefault();

      let settled = false;
      const submit = () => {
        if (settled) return;
        settled = true;
        form.submit(); // native submit(): does not re-fire the event
      };
      // Never hold the user hostage to a slow request.
      const timer = window.setTimeout(submit, 3000);
      void nativePush
        .getToken()
        .then(({ token }) => unbind(token))
        .catch(() => undefined)
        .finally(() => {
          window.clearTimeout(timer);
          submit();
        });
    };
    document.addEventListener("submit", onLogout, true);

    return () => {
      cancelled = true;
      document.removeEventListener("submit", onLogout, true);
    };
  }, []);

  return null;
}

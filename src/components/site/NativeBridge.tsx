"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { Capacitor } from "@capacitor/core";
import { App } from "@capacitor/app";

/**
 * Capacitor native bridge (no-op on the plain web/PWA build).
 * - Android back button: go back in-WebView, else minimise the app.
 * - Refresh server data when returning to the foreground.
 * Nothing rendered.
 */
export default function NativeBridge() {
  const router = useRouter();

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    const back = App.addListener("backButton", ({ canGoBack }) => {
      if (canGoBack || window.history.length > 1) {
        window.history.back();
      } else {
        void App.minimizeApp();
      }
    });

    const state = App.addListener("appStateChange", ({ isActive }) => {
      if (isActive) router.refresh();
    });

    return () => {
      void back.then((h) => h.remove());
      void state.then((h) => h.remove());
    };
  }, [router]);

  return null;
}

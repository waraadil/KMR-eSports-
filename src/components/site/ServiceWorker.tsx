"use client";

import { useEffect } from "react";
import { Capacitor } from "@capacitor/core";

/** Registers the PWA service worker in production builds only (not inside the native Capacitor shell). */
export default function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;
    if (Capacitor.isNativePlatform()) return; // native shell doesn't need a SW
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);
  return null;
}

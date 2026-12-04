"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Clear Next's client-side router cache and re-fetch server state once this
 * page mounts, so a previously prefetched / cached RSC payload can never
 * replay stale rows (e.g. a tournament deleted just before navigating here).
 */
export default function RefreshOnMount() {
  const router = useRouter();
  useEffect(() => {
    router.refresh();
  }, [router]);
  return null;
}

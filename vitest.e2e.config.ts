import { defineConfig } from "vitest/config";
import path from "node:path";

/**
 * End-to-end suite: boots the real production build (`next start`) on a
 * throwaway database and drives it over HTTP — auth lifecycle, CSRF origin
 * guard, webhook signatures, organizer promote and rate-limit keying.
 * Separate from the unit suite (`npm test`) because it needs `npm run build`
 * first and takes a few seconds to boot the server.
 */
export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    environment: "node",
    include: ["e2e/**/*.test.ts"],
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
  },
});

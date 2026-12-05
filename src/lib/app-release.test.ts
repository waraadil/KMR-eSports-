import { describe, expect, it } from "vitest";
import { compareVersions, latestRelease, releaseFor, releasesAfter } from "./app-release";

describe("app release helpers", () => {
  it("compares numeric versions, not strings", () => {
    expect(compareVersions("2.0.1", "2.0.0")).toBeGreaterThan(0);
    expect(compareVersions("1.0", "2.0.1")).toBeLessThan(0);
    expect(compareVersions("2.0.1", "2.0.1")).toBe(0);
    expect(compareVersions("2.0", "2.0.0")).toBe(0); // missing segments are zero
    expect(compareVersions("2.10.0", "2.9.9")).toBeGreaterThan(0); // not string order
  });

  it("exposes the newest release first", () => {
    const versions = releasesAfter("0");
    expect(latestRelease().version).toBe(versions[0].version);
    expect(versions.length).toBeGreaterThan(0);
  });

  it("finds an exact release and ignores unknown versions", () => {
    expect(releaseFor("2.0.1")?.changes.length).toBeGreaterThan(0);
    expect(releaseFor("0.0.1")).toBeUndefined();
  });
});

import { describe, it, expect } from "vitest";
import { resultsSchema } from "./validators";
import { safeNextPath } from "./utils";

describe("resultsSchema", () => {
  const base = { results: [{ userId: "u1", placement: 1, kills: 5 }] };

  it("accepts a valid single result", () => {
    expect(resultsSchema.safeParse(base).success).toBe(true);
  });

  it("rejects duplicate placements (would double-pay one prize slice)", () => {
    const r = resultsSchema.safeParse({
      results: [
        { userId: "u1", placement: 1, kills: 5 },
        { userId: "u2", placement: 1, kills: 3 },
      ],
    });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toMatch(/unique/i);
  });

  it("rejects the same player listed twice", () => {
    const r = resultsSchema.safeParse({
      results: [
        { userId: "u1", placement: 1, kills: 5 },
        { userId: "u1", placement: 2, kills: 2 },
      ],
    });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toMatch(/once/i);
  });

  it("allows multiple null placements (participants with no rank)", () => {
    const r = resultsSchema.safeParse({
      results: [
        { userId: "u1", placement: null, kills: 5 },
        { userId: "u2", placement: null, kills: 3 },
      ],
    });
    expect(r.success).toBe(true);
  });

  it("rejects an empty result set", () => {
    expect(resultsSchema.safeParse({ results: [] }).success).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps same-origin paths", () => {
    expect(safeNextPath("/dashboard")).toBe("/dashboard");
    expect(safeNextPath("/tournaments/foo?x=1")).toBe("/tournaments/foo?x=1");
  });

  it("blocks open redirects", () => {
    expect(safeNextPath("//evil.com")).toBe("/dashboard");
    expect(safeNextPath("https://evil.com")).toBe("/dashboard");
    expect(safeNextPath("javascript:alert(1)")).toBe("/dashboard");
    expect(safeNextPath(undefined)).toBe("/dashboard");
    expect(safeNextPath("")).toBe("/dashboard");
  });

  it("honours a custom fallback", () => {
    expect(safeNextPath("//evil.com", "/login")).toBe("/login");
  });
});

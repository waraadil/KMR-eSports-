import { describe, it, expect } from "vitest";
import { clientIp } from "./ratelimit";

// getDb() is lazy — importing ratelimit.ts never opens a connection, so these
// tests run offline like the rest of the suite.
function req(headers: Record<string, string>): Request {
  return new Request("https://kmr-e-sports.vercel.app/api/auth/login", {
    method: "POST",
    headers,
  });
}

describe("clientIp", () => {
  it("prefers Vercel's own x-vercel-forwarded-for stamp", () => {
    const r = req({
      "x-vercel-forwarded-for": "203.0.113.7",
      "x-forwarded-for": "198.51.100.9",
    });
    expect(clientIp(r)).toBe("203.0.113.7");
  });

  it("falls back to x-forwarded-for when the Vercel stamp is absent", () => {
    expect(clientIp(req({ "x-forwarded-for": "198.51.100.9" }))).toBe(
      "198.51.100.9",
    );
  });

  it("takes the rightmost entry of a proxy chain, not the client-claimed left", () => {
    // Attacker sends XFF: forged; each proxy appends what it saw. Bucket must
    // follow the entry added by the proxy nearest us, or rotating the forged
    // value resets the rate limit every request.
    const r = req({
      "x-forwarded-for": "1.2.3.4, 5.6.7.8, 203.0.113.7",
    });
    expect(clientIp(r)).toBe("203.0.113.7");
  });

  it("ignores empty entries in the chain", () => {
    const r = req({ "x-forwarded-for": " , 203.0.113.7 ,," });
    expect(clientIp(r)).toBe("203.0.113.7");
  });

  it("falls back to x-real-ip, then one shared local bucket", () => {
    expect(clientIp(req({ "x-real-ip": "198.51.100.9" }))).toBe(
      "198.51.100.9",
    );
    expect(clientIp(req({}))).toBe("local");
    expect(clientIp(req({ "x-forwarded-for": " , " }))).toBe("local");
  });
});

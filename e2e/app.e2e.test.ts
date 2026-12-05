import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { spawn, type ChildProcess } from "node:child_process";
import { createHmac } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

/**
 * Black-box e2e against the production build. Boots `next start` on a fresh
 * throwaway database (seeded by the server itself with the admin account),
 * then exercises auth, CSRF, webhook signatures, the organizer promote flow
 * and rate-limit keying purely over HTTP.
 */

const PORT = 4400 + (process.pid % 500);
const BASE = `http://127.0.0.1:${PORT}`;
const SESSION = "kmr_session";
const ADMIN_EMAIL = "admin@kmr.gg";
const ADMIN_PASSWORD = "Admin@123";

let server: ChildProcess;
let serverLog = "";
let seq = 0;
const workDir = mkdtempSync(path.join(tmpdir(), "kmr-e2e-"));

type CallOpts = {
  body?: unknown;
  cookie?: string;
  origin?: string;
  /** Value for X-Forwarded-For — may be a full proxy chain. */
  ip?: string;
  headers?: Record<string, string>;
};

async function call(method: string, urlPath: string, opts: CallOpts = {}): Promise<Response> {
  const headers: Record<string, string> = { ...(opts.headers ?? {}) };
  // Strings are sent verbatim (raw webhook payloads); objects are JSON.
  if (opts.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }
  if (opts.cookie) headers["Cookie"] = `${SESSION}=${opts.cookie}`;
  if (opts.origin) headers["Origin"] = opts.origin;
  if (opts.ip) headers["X-Forwarded-For"] = opts.ip;
  return fetch(BASE + urlPath, {
    method,
    headers,
    body: opts.body === undefined ? undefined : typeof opts.body === "string" ? opts.body : JSON.stringify(opts.body),
    redirect: "manual",
  });
}

function setCookies(res: Response): string[] {
  const h = res.headers as Headers & { getSetCookie?: () => string[] };
  const multi = h.getSetCookie?.();
  if (multi && multi.length > 0) return multi;
  const single = res.headers.get("set-cookie");
  return single ? [single] : [];
}

function sessionCookie(res: Response): string | null {
  const hit = setCookies(res).find((c) => c.startsWith(`${SESSION}=`));
  if (!hit) return null;
  const value = hit.split(";")[0].slice(SESSION.length + 1);
  return value || null;
}

function newTag(): string {
  return `u${Date.now().toString(36)}${seq++}`;
}

async function register(ip: string): Promise<string> {
  const tag = newTag();
  const res = await call("POST", "/api/auth/register", {
    ip,
    origin: BASE,
    body: { username: tag, email: `${tag}@e2e.test`, password: "E2e-passw0rd!" },
  });
  expect(res.status).toBe(200);
  const cookie = sessionCookie(res);
  if (!cookie) throw new Error("register did not set a session cookie");
  return cookie;
}

async function login(ip: string, identifier: string, password: string): Promise<Response> {
  return call("POST", "/api/auth/login", { ip, origin: BASE, body: { identifier, password } });
}

async function me(cookie?: string): Promise<{ ok: boolean; user?: { id: string; role: string } }> {
  const res = await call("GET", "/api/auth/me", { cookie });
  return (await res.json()) as { ok: boolean; user?: { id: string; role: string } };
}

beforeAll(async () => {
  server = spawn(
    process.execPath,
    [path.join("node_modules", "next", "dist", "bin", "next"), "start", "-p", String(PORT)],
    {
      cwd: process.cwd(),
      env: {
        ...process.env,
        DATABASE_PATH: path.join(workDir, "e2e.db"),
        AUTH_SECRET: "kmr-e2e-secret",
        KMR_INSECURE_HTTP: "1",
        RAZORPAY_WEBHOOK_SECRET: "e2e-webhook-secret",
      },
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  server.stdout?.on("data", (d: Buffer) => (serverLog += d.toString()));
  server.stderr?.on("data", (d: Buffer) => (serverLog += d.toString()));

  const deadline = Date.now() + 45_000;
  for (;;) {
    try {
      await fetch(`${BASE}/api/auth/me`);
      break;
    } catch {
      if (Date.now() > deadline) {
        throw new Error(`next start never became ready:\n${serverLog}`);
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  }
}, 60_000);

afterAll(() => {
  server?.kill("SIGTERM");
  rmSync(workDir, { recursive: true, force: true });
});

describe("auth session lifecycle", () => {
  const ip = "203.0.113.11";
  let cookie = "";
  let tag = "";

  it("registers and issues a working session", async () => {
    tag = newTag();
    const res = await call("POST", "/api/auth/register", {
      ip,
      origin: BASE,
      body: { username: tag, email: `${tag}@e2e.test`, password: "E2e-passw0rd!" },
    });
    expect(res.status).toBe(200);
    cookie = sessionCookie(res) ?? "";
    expect(cookie).not.toBe("");

    const profile = await me(cookie);
    expect(profile.ok).toBe(true);
    expect(profile.user?.role).toBe("PLAYER");
  });

  it("rejects a wrong password", async () => {
    const res = await login(ip, `${tag}@e2e.test`, "wrong-password");
    expect(res.status).toBe(401);
  });

  it("logs in with the right password", async () => {
    const res = await login(ip, `${tag}@e2e.test`, "E2e-passw0rd!");
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; role: string };
    expect(data.ok).toBe(true);
    expect(data.role).toBe("PLAYER");
    cookie = sessionCookie(res) ?? "";
    expect(cookie).not.toBe("");
  });

  it("requires a session for /api/auth/me", async () => {
    const res = await call("GET", "/api/auth/me");
    expect(res.status).toBe(401);
  });

  it("logs out and clears the cookie", async () => {
    const res = await call("POST", "/api/auth/logout", { cookie, ip, origin: BASE });
    expect(res.status).toBe(303);
    const cleared = setCookies(res).find((c) => c.startsWith(`${SESSION}=`));
    expect(cleared).toBeTruthy();
    expect(cleared?.split(";")[0]).toBe(`${SESSION}=`);
  });
});

describe("CSRF origin guard", () => {
  const ip = "203.0.113.13";
  const creds = { identifier: "nobody@e2e.test", password: "nope" };

  it("rejects a cross-origin unsafe request", async () => {
    const res = await call("POST", "/api/auth/login", {
      ip,
      origin: "https://evil.example",
      body: creds,
    });
    expect(res.status).toBe(403);
    const data = (await res.json()) as { error: string };
    expect(data.error).toBe("Forbidden");
  });

  it("allows same-origin requests", async () => {
    const res = await call("POST", "/api/auth/login", { ip, origin: BASE, body: creds });
    expect(res.status).toBe(401); // passed CSRF, failed credentials
  });

  it("allows requests with no Origin header (Capacitor shell)", async () => {
    const res = await call("POST", "/api/auth/login", { ip, body: creds });
    expect(res.status).toBe(401);
  });
});

describe("payment webhook signatures", () => {
  const ip = "203.0.113.14";
  const raw = JSON.stringify({ event: "ping" });

  it("rejects a bad signature", async () => {
    const res = await call("POST", "/api/payments/webhook", {
      ip,
      body: raw,
      headers: { "X-Razorpay-Signature": "deadbeef" },
    });
    expect(res.status).toBe(401);
  });

  it("rejects a missing signature", async () => {
    const res = await call("POST", "/api/payments/webhook", { ip, body: raw });
    expect(res.status).toBe(401);
  });

  it("accepts a correctly signed payload", async () => {
    const sig = createHmac("sha256", "e2e-webhook-secret").update(raw).digest("hex");
    const res = await call("POST", "/api/payments/webhook", {
      ip,
      body: raw,
      headers: { "X-Razorpay-Signature": sig },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean };
    expect(data.ok).toBe(true);
  });
});

describe("organizer promote", () => {
  const ip = "203.0.113.15";
  let playerCookie = "";
  let playerId = "";
  let adminCookie = "";
  let adminId = "";

  beforeAll(async () => {
    playerCookie = await register(ip);
    playerId = (await me(playerCookie)).user?.id ?? "";
    expect(playerId).not.toBe("");

    const res = await login(ip, ADMIN_EMAIL, ADMIN_PASSWORD);
    expect(res.status).toBe(200);
    adminCookie = sessionCookie(res) ?? "";
    adminId = (await me(adminCookie)).user?.id ?? "";
    expect(adminId).not.toBe("");
  });

  it("blocks a player from organizer endpoints", async () => {
    const res = await call("POST", "/api/tournaments", {
      cookie: playerCookie,
      ip,
      origin: BASE,
      body: {},
    });
    expect(res.status).toBe(403);
  });

  it("blocks a non-admin from changing roles", async () => {
    const res = await call("POST", `/api/admin/users/${playerId}/role`, {
      cookie: playerCookie,
      ip,
      origin: BASE,
      body: { role: "ORGANIZER" },
    });
    expect(res.status).toBe(403);
  });

  it("refuses self-changes", async () => {
    const res = await call("POST", `/api/admin/users/${adminId}/role`, {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: { role: "ORGANIZER" },
    });
    expect(res.status).toBe(422);
  });

  it("refuses granting ADMIN through the API", async () => {
    const res = await call("POST", `/api/admin/users/${playerId}/role`, {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: { role: "ADMIN" },
    });
    expect(res.status).toBe(422);
  });

  it("404s an unknown user", async () => {
    const res = await call("POST", "/api/admin/users/usr_does_not_exist/role", {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: { role: "ORGANIZER" },
    });
    expect(res.status).toBe(404);
  });

  it("promotes — and the SAME session gains the role with no re-login", async () => {
    const up = await call("POST", `/api/admin/users/${playerId}/role`, {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: { role: "ORGANIZER" },
    });
    expect(up.status).toBe(200);
    expect(((await up.json()) as { role: string }).role).toBe("ORGANIZER");

    // Same player cookie as before the promote — role must be live already.
    const profile = await me(playerCookie);
    expect(profile.user?.role).toBe("ORGANIZER");

    // Organizer gate passes now; only payload validation fails (422, not 403).
    const gated = await call("POST", "/api/tournaments", {
      cookie: playerCookie,
      ip,
      origin: BASE,
      body: {},
    });
    expect(gated.status).toBe(422);
  });

  it("hides money/admin sections from organizers in the control room", async () => {
    const orgPage = await call("GET", "/admin", { cookie: playerCookie });
    expect(orgPage.status).toBe(200);
    const orgHtml = await orgPage.text();
    expect(orgHtml).toContain("Tournament");
    expect(orgHtml).not.toContain("Withdrawal requests");
    expect(orgHtml).not.toContain("Entry fees collected");
    expect(orgHtml).not.toContain("Prizes paid out");
    expect(orgHtml).not.toContain("Registered players");

    const adminPage = await call("GET", "/admin", { cookie: adminCookie });
    expect(adminPage.status).toBe(200);
    const adminHtml = await adminPage.text();
    expect(adminHtml).toContain("Withdrawal requests");
    expect(adminHtml).toContain("Entry fees collected");
    expect(adminHtml).toContain("Prizes paid out");
  }, 30_000);

  it("demotes back to player", async () => {
    const down = await call("POST", `/api/admin/users/${playerId}/role`, {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: { role: "PLAYER" },
    });
    expect(down.status).toBe(200);

    const gated = await call("POST", "/api/tournaments", {
      cookie: playerCookie,
      ip,
      origin: BASE,
      body: {},
    });
    expect(gated.status).toBe(403);
  });
});

describe("rate-limit keying (X-Forwarded-For hardening)", () => {
  const real = "203.0.113.99";
  const creds = { identifier: "nobody@e2e.test", password: "nope" };

  it("keys on the rightmost entry — rotating forged left entries does not reset the bucket", async () => {
    // 10 failed logins: same proxy-added (rightmost) IP, a DIFFERENT forged
    // leftmost entry each time. If the limiter keyed on the left entry (the
    // old bug), every attempt would get a fresh bucket and none would trip.
    for (let i = 1; i <= 10; i++) {
      const res = await call("POST", "/api/auth/login", {
        ip: `1.2.3.${i}, ${real}`,
        origin: BASE,
        body: creds,
      });
      expect(res.status).toBe(401);
    }

    // 11th attempt: brand-new forged entry, SAME real IP → still limited.
    const blocked = await call("POST", "/api/auth/login", {
      ip: `9.9.9.9, ${real}`,
      origin: BASE,
      body: creds,
    });
    expect(blocked.status).toBe(429);

    // A genuinely different client IP still has its own fresh bucket.
    const fresh = await call("POST", "/api/auth/login", {
      ip: "203.0.113.98",
      origin: BASE,
      body: creds,
    });
    expect(fresh.status).toBe(401);
  }, 30_000);
});

describe("profile (PATCH /api/auth/me)", () => {
  it("registered user can update name, bio, avatar and password", async () => {
    const cookie = await register("203.0.113.220");
    const tag = newTag();

    // update profile fields
    const res = await call("PATCH", "/api/auth/me", {
      cookie,
      origin: BASE,
      body: {
        username: tag,
        bio: "hello world",
        avatar_color: "#112233",
        avatar: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      },
    });
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; user?: { username: string; bio: string; avatar_color: string; avatar: string | null } };
    expect(data.ok).toBe(true);
    expect(data.user?.username).toBe(tag);
    expect(data.user?.bio).toBe("hello world");
    expect(data.user?.avatar_color).toBe("#112233");
    expect(data.user?.avatar).toContain("data:image/png;base64,");

    // GET reflects changes
    const after = await me(cookie);
    expect(after.ok).toBe(true);

    // change password then log in with the new one
    const pw = await call("PATCH", "/api/auth/me", {
      cookie,
      origin: BASE,
      body: { currentPassword: "E2e-passw0rd!", newPassword: "E2e-passw0rd!-2" },
    });
    expect(pw.status).toBe(200);
    const relog = await login("203.0.113.221", tag, "E2e-passw0rd!-2");
    expect(relog.status).toBe(200);

    // wrong current password rejected
    const bad = await call("PATCH", "/api/auth/me", {
      cookie,
      origin: BASE,
      body: { currentPassword: "nope", newPassword: "Whatever123" },
    });
    expect(bad.status).toBe(403);

    // invalid input rejected
    const badName = await call("PATCH", "/api/auth/me", { cookie, origin: BASE, body: { username: "a" } });
    expect(badName.status).toBe(400);
    const badColor = await call("PATCH", "/api/auth/me", { cookie, origin: BASE, body: { avatar_color: "red" } });
    expect(badColor.status).toBe(400);
    const badAvatar = await call("PATCH", "/api/auth/me", { cookie, origin: BASE, body: { avatar: "javascript:alert(1)" } });
    expect(badAvatar.status).toBe(400);
  }, 30_000);

  it("rejects unauthenticated profile updates", async () => {
    const res = await call("PATCH", "/api/auth/me", { origin: BASE, body: { username: "nope123" } });
    expect(res.status).toBe(401);
  });
});

describe("wallet entry fees", () => {
  const ip = "203.0.113.40";
  let playerCookie = "";
  let adminCookie = "";
  let tournamentId = "";

  beforeAll(async () => {
    playerCookie = await register(ip);
    const res = await login(ip, ADMIN_EMAIL, ADMIN_PASSWORD);
    expect(res.status).toBe(200);
    adminCookie = sessionCookie(res) ?? "";

    const create = await call("POST", "/api/tournaments", {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: {
        title: `Wallet Cup ${Date.now()}`,
        gameId: "game_bgmi",
        description: "wallet entry fee flow test",
        format: "Solo",
        mode: "Solo",
        map: "",
        platform: "Mobile",
        entryFeePaise: 7000,
        prizePoolPaise: 10000,
        maxSlots: 8,
        startsAt: new Date(Date.now() + 86_400_000).toISOString(),
        rules: [],
        featured: false,
      },
    });
    expect(create.status).toBe(200);
    tournamentId = ((await create.json()) as { id: string }).id;
    expect(tournamentId).toBeTruthy();
  });

  it("announces the new tournament to players", async () => {
    const dash = await call("GET", "/dashboard", { cookie: playerCookie });
    expect(dash.status).toBe(200);
    expect(await dash.text()).toContain("New tournament:");
  });

  it("refuses a paid entry with an empty wallet", async () => {
    const res = await call("POST", "/api/payments/order", {
      cookie: playerCookie,
      ip,
      origin: BASE,
      body: { tournamentId, ign: "WalletProbe" },
    });
    expect(res.status).toBe(402);
  });

  it("credits a deposit, pays the entry, and refunds it when the tournament is cancelled", async () => {
    const utr = `T${Date.now()}`;
    const dep = await call("POST", "/api/wallet/deposit", {
      cookie: playerCookie,
      ip,
      origin: BASE,
      body: { amountPaise: 10_000, utr, remark: "KMRI(100)#TEST" },
    });
    expect(dep.status).toBe(200);
    const { depositId } = (await dep.json()) as { depositId: string };

    // Same UTR can't be claimed twice.
    const dup = await call("POST", "/api/wallet/deposit", {
      cookie: playerCookie,
      ip,
      origin: BASE,
      body: { amountPaise: 10_000, utr },
    });
    expect(dup.status).toBe(409);

    const approve = await call("POST", "/api/admin/deposits", {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: { id: depositId, action: "APPROVED" },
    });
    expect(approve.status).toBe(200);

    const wallet = async () =>
      ((await me(playerCookie)) as { user?: { wallet_balance: number } }).user?.wallet_balance;
    expect(await wallet()).toBe(10_000);

    const entry = await call("POST", "/api/payments/order", {
      cookie: playerCookie,
      ip,
      origin: BASE,
      body: { tournamentId, ign: "WalletProbe" },
    });
    expect(entry.status).toBe(200);
    expect(await wallet()).toBe(3_000);

    const cancel = await call("PATCH", `/api/tournaments/${tournamentId}`, {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: { status: "CANCELLED" },
    });
    expect(cancel.status).toBe(200);
    expect(await wallet()).toBe(10_000);
  }, 30_000);
});

describe("tournament notifications", () => {
  const ip = "203.0.113.41";
  let playerCookie = "";
  let adminCookie = "";
  let tournamentId = "";
  let slug = "";

  beforeAll(async () => {
    playerCookie = await register(ip);
    const res = await login(ip, ADMIN_EMAIL, ADMIN_PASSWORD);
    adminCookie = sessionCookie(res) ?? "";

    const create = await call("POST", "/api/tournaments", {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: {
        title: `Notify Cup ${Date.now()}`,
        gameId: "game_bgmi",
        description: "notification flow test",
        format: "Solo",
        mode: "Solo",
        map: "",
        platform: "Mobile",
        entryFeePaise: 0,
        prizePoolPaise: 1000,
        maxSlots: 8,
        startsAt: new Date(Date.now() + 15 * 60_000).toISOString(), // inside T-20
        rules: [],
        featured: false,
      },
    });
    expect(create.status).toBe(200);
    const data = (await create.json()) as { id: string; slug: string };
    tournamentId = data.id;
    slug = data.slug;

    // Credentials publishable inside the 20-minute window.
    const room = await call("PATCH", `/api/tournaments/${tournamentId}`, {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: { roomId: "ROOM123", roomPassword: "pass123" },
    });
    expect(room.status).toBe(200);

    const reg = await call("POST", `/api/tournaments/${tournamentId}/register`, {
      cookie: playerCookie,
      ip,
      origin: BASE,
      body: { ign: "NotifyProbe" },
    });
    expect(reg.status).toBe(200);
  });

  it("sends the T-20 countdown notification, then swaps it for the reveal", async () => {
    // Opening the tournament page runs the lobby sweep.
    expect((await call("GET", `/tournaments/${slug}`, { cookie: playerCookie })).status).toBe(200);
    let dash = await (await call("GET", "/dashboard", { cookie: playerCookie })).text();
    expect(dash).toContain("Lobby countdown");

    // Move the start inside the final 5 minutes.
    const moved = await call("PATCH", `/api/tournaments/${tournamentId}`, {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: { startsAt: new Date(Date.now() + 4 * 60_000).toISOString() },
    });
    expect(moved.status).toBe(200);

    expect((await call("GET", `/tournaments/${slug}`, { cookie: playerCookie })).status).toBe(200);
    dash = await (await call("GET", "/dashboard", { cookie: playerCookie })).text();
    expect(dash).toContain("Lobby is open");
    expect(dash).toContain("ROOM123");
  }, 30_000);

  it("notifies registered participants when details change", async () => {
    const upd = await call("PATCH", `/api/tournaments/${tournamentId}`, {
      cookie: adminCookie,
      ip,
      origin: BASE,
      body: { title: `Notify Cup Renamed ${Date.now()}` },
    });
    expect(upd.status).toBe(200);
    const dash = await (await call("GET", "/dashboard", { cookie: playerCookie })).text();
    expect(dash).toContain("Tournament updated:");
  }, 30_000);
});

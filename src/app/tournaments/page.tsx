import Link from "next/link";
import { Search, Swords } from "lucide-react";
import PageShell from "@/components/site/PageShell";
import Section from "@/components/site/Section";
import Reveal, { Stagger, StaggerItem } from "@/components/motion/Reveal";
import TournamentCard from "@/components/tournaments/TournamentCard";
import { listGames, listTournaments } from "@/db/queries";

export const dynamic = "force-dynamic";

export const metadata = { title: "Tournaments" };

type SP = { [key: string]: string | string[] | undefined };

function pick(sp: SP, key: string): string {
  const v = sp[key];
  return typeof v === "string" ? v : "";
}

export default async function TournamentsPage({ searchParams }: { searchParams: SP }) {
  const status = pick(searchParams, "status") || "ALL";
  const game = pick(searchParams, "game") || "all";
  const platform = pick(searchParams, "platform") || "all";
  const fee = pick(searchParams, "fee");
  const q = pick(searchParams, "q");

  const { __dbgLog, __modInst } = await import("@/db");
  const logMark = __dbgLog.length;

  const games = await listGames();
  const tournaments = await listTournaments({
    status: status as "LIVE" | "UPCOMING" | "COMPLETED" | "ALL",
    game,
    platform,
    fee: fee === "free" ? "free" : fee === "paid" ? "paid" : undefined,
    q: q || undefined,
  });

  // TEMP DEBUG (revert after diagnosis): expose query truth in the payload.
  let dbg = "unset";
  try {
    const { getDb, getRawClient, __dbgLog: L } = await import("@/db");
    const rawExec = async (label: string, sql: string) => {
      const t0 = Date.now();
      const c = await getRawClient();
      const rs = await c.execute(sql);
      L.push(`RAWOK@${t0} ${Date.now() - t0}ms rows=${rs.rows.length} cols=${rs.columns.length} :: ${label} :: shape=${JSON.stringify(rs).slice(0, 260)}`);
      return rs;
    };
    const d1 = getDb();
    const d2 = getDb();
    const ambient = d1 === d2; // getDb() returns the SAME instance only inside a transaction

    const JOIN_SQL = `SELECT COUNT(*) n FROM tournaments t JOIN games g ON g.id = t.game_id WHERE t.status != 'CANCELLED'`;
    const BIG_SQL = `SELECT t.*, g.name AS game_name, g.slug AS game_slug, g.cover AS game_cover, g.accent AS game_accent,
    (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id = t.id AND r.status = 'CONFIRMED') AS filled_slots
  FROM tournaments t
  JOIN games g ON g.id = t.game_id WHERE t.status != 'CANCELLED' ORDER BY CASE t.status WHEN 'LIVE' THEN 0 WHEN 'UPCOMING' THEN 1 ELSE 2 END, t.starts_at ASC`;

    const rAll = await rawExec("rawBare", "SELECT id, status, game_id FROM tournaments");
    const rows = rAll.rows.map((x) => {
      const o = x as unknown as { id: string; status: string | null; game_id: string | null };
      return `${o.status ?? "NULL"}/${o.game_id ?? "NULL"}`;
    }).join(",");
    const rawN = rAll.rows.length;
    const rawBig = await rawExec("rawBig", BIG_SQL);
    const rawBig2 = await rawExec("rawBig2", BIG_SQL);
    const rawJoin = Number(((await rawExec("rawJoin", JOIN_SQL)).rows[0] as unknown as { n: number }).n);
    const dbAll = Number(((await d1.prepare("SELECT COUNT(*) n FROM tournaments").get<{ n: number }>())?.n ?? -1));
    const dbJoin = Number(((await d1.prepare(JOIN_SQL).get<{ n: number }>())?.n ?? -1));

    const t0 = Date.now();
    const again = await listTournaments({
      status: status as "LIVE" | "UPCOMING" | "COMPLETED" | "ALL",
      game, platform,
      fee: fee === "free" ? "free" : fee === "paid" ? "paid" : undefined,
      q: q || undefined,
    });
    const dt = Date.now() - t0;
    const t1 = Date.now();
    const again2 = await listTournaments({
      status: status as "LIVE" | "UPCOMING" | "COMPLETED" | "ALL",
      game, platform,
      fee: fee === "free" ? "free" : fee === "paid" ? "paid" : undefined,
      q: q || undefined,
    });
    const dt2 = Date.now() - t1;

    const u = process.env.DATABASE_URL || process.env.TURSO_DATABASE_URL || "file";
    let host = "file";
    try { host = new URL(u).host || "file"; } catch { host = String(u).slice(0, 24); }

    // TEMP DEBUG round 7: definitive bake-off — same SQL, sequential, measure rows+timing+first slug
    const BAKE_SQL = `SELECT t.*, g.name AS game_name, g.slug AS game_slug, g.cover AS game_cover, g.accent AS game_accent,
    (SELECT COUNT(*) FROM registrations r WHERE r.tournament_id = t.id AND r.status = 'CONFIRMED') AS filled_slots
  FROM tournaments t
  JOIN games g ON g.id = t.game_id WHERE t.status != 'CANCELLED' ORDER BY CASE t.status WHEN 'LIVE' THEN 0 WHEN 'UPCOMING' THEN 1 ELSE 2 END, t.starts_at ASC`;
    const c2 = await getRawClient();
    const d3 = getDb();
    async function measure(label: string, fn: () => Promise<{ rows: unknown[] }>) {
      const a = Date.now();
      try {
        const rs = await fn();
        const first = rs.rows[0] as Record<string, unknown> | undefined;
        return { label, ms: Date.now() - a, rows: rs.rows.length, firstSlug: (first?.slug ?? null) as string | null };
      } catch (e) {
        return { label, ms: Date.now() - a, err: e instanceof Error ? e.message : String(e) };
      }
    }
    const baked = [
      await measure("raw-string", () => c2.execute(BAKE_SQL)),
      await measure("raw-object", () => c2.execute({ sql: BAKE_SQL, args: [] })),
      await measure("stmt.all", async () => ({ rows: await d3.prepare(BAKE_SQL).all() })),
      await measure("stmt.get", async () => { const r = await d3.prepare(BAKE_SQL).get(); return { rows: r ? [r] : [] }; }),
      await measure("stmt.all-2", async () => ({ rows: await d3.prepare(BAKE_SQL).all() })),
      await measure("raw-string-2", () => c2.execute(BAKE_SQL)),
    ];

    dbg = JSON.stringify({
      g: games.length,
      t: tournaments.length,
      slugs: tournaments.map((x) => x.slug).join(","),
      again: again.length,
      againSlugs: again.map((x) => x.slug).join(","),
      again2: again2.length,
      dt, dt2,
      raw: rawN, rawBig: rawBig.rows.length, rawBig2: rawBig2.rows.length,
      rawJoin, dbAll, dbJoin, ambient,
      rows,
      inst: __modInst,
      local: String(u).startsWith("file:"),
      status, game, platform, fee, q,
      sp: JSON.stringify(searchParams),
      host,
      pid: process.pid,
      up: Math.round(process.uptime()),
      ts: Date.now(),
      baked,
      log: __dbgLog.slice(logMark),
    });
  } catch (e) {
    dbg = "ERR:" + (e instanceof Error ? e.message : String(e));
  }

  const href = (patch: Record<string, string>) => {
    const params = new URLSearchParams();
    const cur = { status, game, platform, fee, q, ...patch };
    for (const [k, v] of Object.entries(cur)) {
      if (v && v !== "ALL" && v !== "all") params.set(k, v);
    }
    const s = params.toString();
    return `/tournaments${s ? `?${s}` : ""}`;
  };

  const STATUS_TABS = [
    { id: "ALL", label: "All" },
    { id: "LIVE", label: "Live now" },
    { id: "UPCOMING", label: "Upcoming" },
    { id: "COMPLETED", label: "Completed" },
  ];

  return (
    <PageShell theme="theme-violet">
      <Section className="pt-36 md:pt-44">
        <Reveal>
          <p className="eyebrow mb-4">All arenas</p>
          <div className="flex flex-wrap items-end justify-between gap-6">
            <h1 className="max-w-2xl font-display text-4xl font-bold leading-[1.04] tracking-tightest text-white md:text-[3.4rem]">
              Find your next <span className="text-accent text-glow">battle</span>
            </h1>
            <p
              data-dbg={dbg}
              className="pb-1 font-tech text-[12px] uppercase tracking-[0.22em] text-zinc-500"
            >
              {tournaments.length} tournament{tournaments.length === 1 ? "" : "s"} found
            </p>
          </div>
        </Reveal>

        {/* filter bar */}
        <Reveal delay={0.1}>
          <div className="card mt-12 space-y-5 p-5 md:p-6">
            <div className="flex flex-wrap items-center gap-2.5">
              {STATUS_TABS.map((t) => (
                <Link
                  key={t.id}
                  href={href({ status: t.id === "ALL" ? "" : t.id })}
                  data-active={status === t.id}
                  className="chip rounded-full px-5 py-2.5 font-tech text-[12px] font-semibold uppercase tracking-[0.14em] text-zinc-300"
                >
                  {t.label}
                </Link>
              ))}
              <span className="mx-1 hidden h-5 w-px bg-white/10 sm:block" />
              <Link
                href={href({ fee: fee === "free" ? "" : "free" })}
                data-active={fee === "free"}
                className="chip rounded-full px-5 py-2.5 font-tech text-[12px] font-semibold uppercase tracking-[0.14em] text-zinc-300"
              >
                Free entry
              </Link>
              <Link
                href={href({ fee: fee === "paid" ? "" : "paid" })}
                data-active={fee === "paid"}
                className="chip rounded-full px-5 py-2.5 font-tech text-[12px] font-semibold uppercase tracking-[0.14em] text-zinc-300"
              >
                Paid
              </Link>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href={href({ game: "" })}
                data-active={game === "all"}
                className="chip rounded-full px-5 py-2.5 font-tech text-[12px] font-semibold uppercase tracking-[0.14em] text-zinc-300"
              >
                All games
              </Link>
              {games.map((g) => (
                <Link
                  key={g.id}
                  href={href({ game: g.slug })}
                  data-active={game === g.slug}
                  className="chip rounded-full px-5 py-2.5 font-tech text-[12px] font-semibold uppercase tracking-[0.14em] text-zinc-300"
                >
                  {g.name}
                </Link>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {["all", "Mobile", "PC", "Console"].map((p) => (
                <Link
                  key={p}
                  href={href({ platform: p === "all" ? "" : p })}
                  data-active={platform === p}
                  className="chip rounded-full px-5 py-2.5 font-tech text-[12px] font-semibold uppercase tracking-[0.14em] text-zinc-300"
                >
                  {p === "all" ? "All platforms" : p}
                </Link>
              ))}

              <form action="/tournaments" method="get" className="relative ml-auto w-full sm:w-64">
                {status !== "ALL" && <input type="hidden" name="status" value={status} />}
                {game !== "all" && <input type="hidden" name="game" value={game} />}
                {platform !== "all" && <input type="hidden" name="platform" value={platform} />}
                {fee && <input type="hidden" name="fee" value={fee} />}
                <Search size={15} className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500" />
                <input
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder="Search tournaments…"
                  className="input !rounded-full !pl-11"
                />
              </form>
            </div>
          </div>
        </Reveal>

        {/* grid */}
        {tournaments.length > 0 ? (
          <Stagger className="mt-12 grid gap-6 sm:grid-cols-2 lg:grid-cols-3" step={0.06}>
            {tournaments.map((t) => (
              <StaggerItem key={t.id}>
                <TournamentCard t={t} />
              </StaggerItem>
            ))}
          </Stagger>
        ) : (
          <div className="card mt-12 flex flex-col items-center gap-4 py-20 text-center">
            <Swords size={28} className="text-zinc-600" />
            <p className="font-display text-lg font-bold text-white">No lobbies match those filters</p>
            <p className="max-w-sm text-sm text-zinc-500">
              Try clearing a filter or check back soon — new tournaments drop every week.
            </p>
            <Link
              href="/tournaments"
              className="btn-accent mt-2 rounded-full px-6 py-3 font-tech text-[12px] font-bold uppercase tracking-[0.16em]"
            >
              Clear filters
            </Link>
          </div>
        )}
      </Section>
    </PageShell>
  );
}

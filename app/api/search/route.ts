import { and, desc, eq, ne, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { reports } from "../../../db/schema";
import { decodeVec, scoreMatch } from "../../../lib/clip-match";
import { getAppConfig } from "../../../lib/config";
import { ensureDb } from "../../../lib/ensure-db";
import { checkRateLimit, clientIp } from "../../../lib/rate-limit";
import { cardFields, visibleReport, fail, json, matchOptionsFromConfig, publicItem, readJson, viewer } from "../../../lib/server";

/** Lists cases, or ranks them when there are words, a CLIP text vector or a CLIP photo vector. */
export async function POST(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  const cfg = await getAppConfig();
  if (!(await checkRateLimit(`search:${me || clientIp(r)}`, cfg.settings.rateLimitSearchesPerMin, 60_000))) {
    return fail("Slow down a bit — too many searches in a minute.", 429);
  }
  const body = await readJson<{ q?: string; textVec?: string; photoVec?: string; zone?: string; kind?: string }>(r);
  if (!body) return fail("Invalid request body.");
  const q = (body.q ?? "").trim().slice(0, 200);
  const textVec = decodeVec(body.textVec ?? "");
  const photoVec = decodeVec(body.photoVec ?? "");
  const searching = Boolean(q || photoVec);

  const query = getDb().select({
    ...cardFields,
    imageVec: textVec || photoVec ? reports.imageVec : sql<string>`''`,
  }).from(reports).where(and(
    visibleReport(),
    ne(reports.status, "Archived"),
    searching ? ne(reports.status, "Returned") : undefined,
    body.kind && body.kind !== "all" ? eq(reports.kind, body.kind) : undefined,
    body.zone && body.zone !== "all"
      ? sql`instr(',' || ${reports.zones} || ',', ${"," + body.zone + ","}) > 0` : undefined,
  )).orderBy(desc(reports.created));
  const rows = await query;

  if (!searching) return json(rows.map((x) => publicItem(x, me)));
  const opts = matchOptionsFromConfig(cfg);
  const ranked = rows
    .map((x) => ({ x, m: scoreMatch({ text: q, textVec, photoVec }, x, opts) }))
    .sort((a, b) => b.m.score - a.m.score || b.x.created - a.x.created);
  // Drop the long tail of faint matches behind a clear one
  const floor = (ranked[0]?.m.score ?? 0) * 0.4;
  return json(
    ranked
      .filter(({ m }) => m.score > 0 && m.score >= floor)
      .map(({ x, m }) => publicItem(x, me, m))
  );
}

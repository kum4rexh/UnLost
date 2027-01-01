import { and, eq, ne } from "drizzle-orm";
import { getDb } from "../../../db";
import { pilotCases, reports, surveys } from "../../../db/schema";
import { RECOVERY } from "../../../lib/campus";
import { cosine, decodeVec, keywordScore } from "../../../lib/clip-match";
import { ensureDb } from "../../../lib/ensure-db";
import { demoSignIn, fail, isAdmin, json, readJson, sha256, viewer } from "../../../lib/server";

export async function GET(r: Request) {
  if (!demoSignIn()) return fail("Page unavailable", 404);
  await ensureDb();
  const me = await viewer(r);
  const cases = await getDb().select().from(pilotCases).orderBy(pilotCases.n);
  const answers = await getDb().select().from(surveys);
  const mine = me ? await sha256(`survey:${me}`) : "";
  return json({
    team: isAdmin(me),
    cases,
    survey: {
      total: answers.length,
      answered: answers.some((a) => a.person === mine),
      groups: answers.length ? answers.reduce((s, a) => s + a.groups, 0) / answers.length : 0,
      recovery: RECOVERY.map((label) => ({ label, count: answers.filter((a) => a.recovery === label).length })),
    },
  });
}

export async function POST(r: Request) {
  if (!demoSignIn()) return fail("Page unavailable", 404);
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in with your institute Google account first.", 401);
  const b = await readJson(r);
  if (!b) return fail("Invalid request body.");

  if (b.action === "survey") {
    const item = String(b.item ?? "").trim().slice(0, 80);
    const groups = Math.max(0, Math.min(20, Math.round(Number(b.groups) || 0)));
    const recovery = String(b.recovery ?? "");
    if (!item || !(RECOVERY as readonly string[]).includes(recovery)) return fail("Answer all three questions.");
    const row = { item, groups, recovery, created: Date.now() };
    await getDb()
      .insert(surveys)
      .values({ person: await sha256(`survey:${me}`), ...row })
      .onConflictDoUpdate({ target: surveys.person, set: row });
    return json({ ok: true });
  }

  // Everything below records measurements, so it's limited to the team
  if (!isAdmin(me)) return fail("Only Team Kinetix can record pilot results.", 403);
  const c = await getDb().select().from(pilotCases).where(eq(pilotCases.n, Number(b.n))).get();
  if (!c) return fail("No such case.", 404);
  const set = (v: Partial<typeof pilotCases.$inferInsert>) => getDb().update(pilotCases).set(v).where(eq(pilotCases.n, c.n));

  if (b.action === "start") {
    const item = String(b.item ?? "").trim().slice(0, 80);
    if (!item) return fail("Name the item.");
    await set({ item, started: Date.now(), returned: null, outcome: "", query: "", target: "", clipRank: null, keywordRank: null });
    return json({ ok: true });
  }
  if (b.action === "finish") {
    const outcome = String(b.outcome ?? "");
    if (!c.started) return fail("Start this case first.", 409);
    if (!["returned", "unresolved", "wrong"].includes(outcome)) return fail("Pick an outcome.");
    await set({ outcome, returned: outcome === "returned" ? Date.now() : null });
    return json({ ok: true });
  }
  if (b.action === "reset") {
    await set({ item: "", query: "", target: "", keywordRank: null, clipRank: null, started: null, returned: null, outcome: "" });
    return json({ ok: true });
  }
  if (b.action === "rank") {
    if (!c.started) return fail("Start this case before comparing searches.", 409);
    if (b.started !== undefined && b.started !== c.started) return fail("This case has restarted. Refresh and try again.", 409);
    if (c.route !== "search") return fail("Tagged items don’t use search.");
    const query = String(b.query ?? "").trim().slice(0, 200);
    const target = String(b.target ?? "").trim().toUpperCase();
    const vec = decodeVec(String(b.textVec ?? ""));
    if (!query || !vec) return fail("Type what the owner would search for.");
    const found = await getDb().select({
      caseCode: reports.caseCode, title: reports.title, details: reports.details, place: reports.place,
      created: reports.created, imageVec: reports.imageVec,
    }).from(reports).where(and(eq(reports.kind, "Found"), ne(reports.status, "Returned")));
    if (!found.some((x) => x.caseCode === target)) return fail(`${target || "That case"} isn’t an open found report.`);
    // Position in the list each method would show; 0 when the method never surfaces it. Ties go to the newer report.
    const rank = (score: (x: (typeof found)[number]) => number) => {
      const order = found.map((x) => ({ x, s: score(x) })).filter((o) => o.s > 0).sort((a, z) => z.s - a.s || z.x.created - a.x.created);
      return order.findIndex((o) => o.x.caseCode === target) + 1;
    };
    const keywordRank = rank((x) => keywordScore(query, x));
    const clipRank = rank((x) => cosine(vec, decodeVec(x.imageVec)) ?? 0);
    const saved = await getDb().update(pilotCases).set({ query, target, keywordRank, clipRank })
      .where(and(eq(pilotCases.n, c.n), eq(pilotCases.started, c.started))).returning({ n: pilotCases.n });
    if (!saved.length) return fail("This case changed. Refresh and try again.", 409);
    return json({ ok: true, keywordRank, clipRank });
  }
  return fail("Unknown action.");
}

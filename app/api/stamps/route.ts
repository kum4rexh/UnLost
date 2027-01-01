import { desc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { claims, reports, stamps } from "../../../db/schema";
import type { StampView } from "../../../lib/campus";
import { ensureDb } from "../../../lib/ensure-db";
import { checkRateLimit } from "../../../lib/rate-limit";
import { fail, json, notify, viewer } from "../../../lib/server";

/** The viewer's own album. Nobody else can list it. */
export async function GET(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in first.", 401);
  const rows = await getDb().select().from(stamps).where(eq(stamps.finderEmail, me)).orderBy(desc(stamps.created));
  return json(rows.map((s): StampView => ({ id: s.claimId, title: s.title, category: s.category, place: s.place, note: s.note })));
}

/** The owner thanks the finder, once, after the handover is confirmed. */
export async function POST(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in first.", 401);
  if (!(await checkRateLimit(`stamp:${me}`, 20, 3_600_000))) {
    return fail("Too many thank-you stamps sent this hour.", 429);
  }
  const body = (await r.json().catch(() => ({}))) as { claimId?: string; note?: string };
  const note = String(body.note ?? "").trim().slice(0, 100);
  if (!note) return fail("Write a short note first.");
  const row = await getDb()
    .select({
      claim: { id: claims.id, claimantEmail: claims.claimantEmail, status: claims.status },
      report: { kind: reports.kind, email: reports.email, title: reports.title, category: reports.category, place: reports.place },
    })
    .from(claims)
    .innerJoin(reports, eq(reports.id, claims.reportId))
    .where(eq(claims.id, body.claimId ?? ""))
    .get();
  if (!row || (row.report.kind === "Lost" ? row.report.email : row.claim.claimantEmail) !== me) return fail("That handover doesn’t exist.", 404);
  if (row.claim.status !== "Returned") return fail("Confirm you have the item first.", 409);
  const finderEmail = row.report.kind === "Lost" ? row.claim.claimantEmail : row.report.email;
  const added = await getDb()
    .insert(stamps)
    .values({
      claimId: row.claim.id,
      finderEmail,
      title: row.report.title,
      category: row.report.category,
      place: row.report.place,
      note,
      created: Date.now(),
    })
    .onConflictDoNothing()
    .returning({ id: stamps.claimId });
  if (!added.length) return fail("You’ve already sent a stamp for this one.", 409);
  await notify({ email: finderEmail, kind: "stamp", title: "You got a thank-you stamp", body: `For returning ${row.report.title}. It’s in your album.` });
  return json({ ok: true, message: "Stamp sent. Thank you for closing the loop." });
}

import { and, desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { caseCounter, claims, events, notifications, reports, stamps, users } from "../../../db/schema";
import { CATEGORIES, ZONES, type CaseDetail, type ClaimView } from "../../../lib/campus";
import { decodeVec, tokenize } from "../../../lib/clip-match";
import { studentOf } from "../../../lib/student";
import { getAppConfig } from "../../../lib/config";
import { resolveZoneLabel } from "../../../lib/config-shared";
import { ensureDb } from "../../../lib/ensure-db";
import { checkRateLimit } from "../../../lib/rate-limit";
import { deletePhoto, isValidJpegDataUrl, readPhotoResponse, savePhoto } from "../../../lib/storage";
import { cardFields, visibleReport, fail, isAdmin, json, logEvent, matchNewReport, notify, publicItem, readJson, viewer } from "../../../lib/server";

/** ?photo=id streams a front photo; ?mine=1 lists the viewer's reports; ?id= opens one case. */
export async function GET(r: Request) {
  await ensureDb();
  const params = new URL(r.url).searchParams;

  const photoId = params.get("photo");
  if (photoId) {
    const row = await getDb().select({ photo: reports.photo }).from(reports).where(and(visibleReport(), eq(reports.id, photoId))).get();
    return readPhotoResponse(row?.photo ?? "", "private,max-age=3600");
  }

  const me = await viewer(r);

  if (params.get("mine")) {
    if (!me) return fail("Sign in first.", 401);
    const mine = await getDb().select(cardFields).from(reports).where(and(visibleReport(), eq(reports.email, me))).orderBy(desc(reports.created));
    const claimed = await getDb()
      .select({ report: { ...cardFields, deskLocation: reports.deskLocation }, status: claims.status })
      .from(claims)
      .innerJoin(reports, eq(reports.id, claims.reportId))
      .where(and(visibleReport(), eq(claims.claimantEmail, me)))
      .orderBy(desc(claims.created), desc(sql`claims.rowid`));
    // Keep the latest attempt on the desk. The case still includes the full history.
    const latest = new Map<string, typeof claimed[number]>();
    for (const attempt of claimed) {
      if (!latest.has(attempt.report.id)) latest.set(attempt.report.id, attempt);
    }
    const waiting = await getDb()
      .select({ id: claims.reportId, c: sql<number>`count(*)` })
      .from(claims)
      .innerJoin(reports, eq(reports.id, claims.reportId))
      .where(and(visibleReport(), eq(reports.email, me), or(eq(claims.status, "Pending"), eq(claims.status, "NeedsPhoto"))))
      .groupBy(claims.reportId);
    const waitingById = new Map(waiting.map((w) => [w.id, w.c]));
    return json({
      reports: mine.map((x) => ({ ...publicItem(x, me), waiting: waitingById.get(x.id) ?? 0 })),
      claims: Array.from(latest.values(), ({ report, status }) => ({
        ...publicItem(report, me),
        claim: status === "Approved" && report.kind === "Found" && !report.deskLocation.trim() ? "AwaitingLocation" : status,
      })),
    });
  }

  const key = params.get("id") ?? "";
  const db = getDb();
  const row = await db.select({ ...cardFields, deskLocation: reports.deskLocation, hiddenClue: reports.hiddenClue })
    .from(reports).where(and(visibleReport(), or(eq(reports.id, key), eq(reports.caseCode, key)))).get();
  if (!row) return fail("That case doesn’t exist.", 404);
  const isFinder = me !== "" && row.email === me;
  const [all, trail, myLost] = await Promise.all([
    me
      ? db.select({
          id: claims.id, status: claims.status, claimantEmail: claims.claimantEmail, answer: claims.answer,
          created: claims.created, codeChecked: claims.codeChecked, pickupPoint: claims.pickupPoint, pickupCode: claims.pickupCode,
          hasEvidence: sql<number>`${claims.evidence} <> ''`,
        }).from(claims).where(and(eq(claims.reportId, row.id), isFinder ? undefined : eq(claims.claimantEmail, me)))
          .orderBy(desc(claims.created))
      : Promise.resolve([]),
    db.select().from(events).where(eq(events.reportId, row.id)).orderBy(events.created),
    me
      ? db
          .select({ id: reports.id, caseCode: reports.caseCode, title: reports.title, category: reports.category, status: reports.status })
          .from(reports)
          .where(and(visibleReport(), eq(reports.email, me), eq(reports.kind, "Lost")))
      : Promise.resolve([]),
  ]);
  const returned = all.filter((c) => (row.kind === "Lost" ? isFinder : c.claimantEmail === me) && c.status === "Returned").map((c) => c.id);
  const [names, thanked] = await Promise.all([
    isFinder && all.length
      ? db.select().from(users).where(inArray(users.email, all.map((c) => c.claimantEmail)))
      : Promise.resolve([]),
    returned.length
      ? db.select({ id: stamps.claimId }).from(stamps).where(inArray(stamps.claimId, returned))
      : Promise.resolve([]),
  ]);
  const clueWords = tokenize(row.hiddenClue).filter((w) => w.length > 2);

  const views: ClaimView[] = all
    .filter((c) => isFinder || c.claimantEmail === me)
    .map((c) => {
      const base: ClaimView = {
        id: c.id,
        status: c.status,
        answer: c.answer,
        created: c.created,
        codeChecked: c.codeChecked === 1,
        hasEvidence: Boolean(c.hasEvidence),
      };
      if (row.kind === "Lost") return {
        ...base, deskLocation: c.pickupPoint, who: isFinder ? c.claimantEmail : undefined,
        pickupCode: isFinder && c.status === "Approved" && !c.codeChecked ? c.pickupCode : undefined,
        thanked: thanked.some((t) => t.id === c.id),
      };
      if (isFinder) {
        const said = new Set(tokenize(c.answer));
        return { ...base, who: c.claimantEmail, student: studentOf(c.claimantEmail, names.find((u) => u.email === c.claimantEmail)?.name ?? ""), mentions: clueWords.filter((w) => said.has(w)) };
      }
      if (c.status === "Returned") return { ...base, thanked: thanked.some((t) => t.id === c.id) };
      return c.status === "Approved" && row.deskLocation.trim()
        ? { ...base, pickupCode: c.codeChecked ? undefined : c.pickupCode, deskLocation: row.deskLocation }
        : base;
    });

  const detail: CaseDetail = {
    item: publicItem(row, me),
    events: [
      { note: row.kind === "Lost" ? "Reported lost" : "Found and reported", created: row.created },
      ...trail.map((e) => ({ note: e.note, created: e.created })),
    ],
    claims: views,
    myLost: myLost.filter((l) => l.status !== "Returned").map(({ status: _s, ...l }) => (void _s, l)),
    ...(isFinder ? { hiddenClue: row.hiddenClue, deskLocation: row.deskLocation } : {}),
  };
  return json(detail);
}

export async function POST(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in with your institute Google account to post a report.", 401);
  const cfg = await getAppConfig();
  if ((cfg.settings.maintenanceMode || !cfg.settings.allowNewReports) && !isAdmin(me)) {
    return fail(cfg.settings.maintenanceMode ? cfg.settings.maintenanceMessage : "New reports are paused right now.", 503);
  }
  if (!(await checkRateLimit(`post-item:${me}`, cfg.settings.rateLimitReportsPerHour, 3_600_000))) {
    return fail("You’ve posted a lot of reports this hour. Try again shortly.", 429);
  }

  const b = await readJson(r);
  if (!b) return fail("Invalid request body.");
  const text = (k: string, max: number) => String(b[k] ?? "").trim().slice(0, max);
  const kind = b.kind === "Lost" ? "Lost" : "Found";
  const title = text("title", 80);
  const details = text("details", 600);
  const hiddenClue = text("hiddenClue", 200);
  const allowedCats = new Set([...CATEGORIES.map((c) => c.id as string), ...cfg.categories.filter((c) => c.enabled).map((c) => c.id)]);
  const category = allowedCats.has(String(b.category)) ? String(b.category) : "other";
  const allowedZoneIds = [...new Set([...ZONES.map((z) => z.id as string), ...cfg.zones.filter((z) => z.enabled).map((z) => z.id)])];
  const zones = Array.isArray(b.zones) ? allowedZoneIds.filter((z) => (b.zones as unknown[]).includes(z)) : [];
  const date = text("date", 10);
  const timeApprox = text("timeApprox", 20);
  const photo = String(b.photo ?? "");

  if (!title) return fail("Give the item a short name.");
  if (!zones.length) return fail("Pick at least one place.");
  if (!/^\d{4}-\d\d-\d\d$/.test(date) || !timeApprox) return fail("Add the date and rough time.");
  if (kind === "Found" && !hiddenClue) return fail("Add one hidden detail so you can check who really owns it.");
  if (kind === "Found" && !photo) return fail("Add a front photo of the item.");
  if (photo && !isValidJpegDataUrl(photo)) return fail("That photo didn’t work. Try another one.");
  const vec = (k: string) => (decodeVec(String(b[k] ?? "")) ? String(b[k]) : "");

  const [number] = await getDb().update(caseCounter)
    .set({ last: sql`${caseCounter.last} + 1` }).where(eq(caseCounter.id, 1)).returning();
  const reportId = crypto.randomUUID();
  const storedPhoto = photo ? await savePhoto("reports", reportId, photo) : "";
  const row: typeof reports.$inferSelect = {
    id: reportId,
    caseCode: `UL-${String(number.last).padStart(3, "0")}`,
    owner: me,
    title,
    category,
    place: zones.map((z) => resolveZoneLabel(z, cfg.zones)).join(", "),
    zone: zones[0],
    zones: zones.join(","),
    kind,
    date,
    timeApprox,
    details,
    hiddenClue: kind === "Found" ? hiddenClue : "",
    deskLocation: kind === "Found" ? text("deskLocation", 160) : "",
    route: "Untagged",
    semanticTags: "",
    email: me,
    photo: storedPhoto,
    imageVec: photo ? vec("imageVec") : "",
    textVec: vec("textVec"),
    status: "Open",
    created: Date.now(),
  };
  await getDb().insert(reports).values(row);
  const matches = await matchNewReport(row);
  return json({ id: row.id, caseCode: row.caseCode, matches });
}

/** The finder moves the item to a new pickup point. */
export async function PATCH(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  const body = await readJson<{ id?: string; deskLocation?: string }>(r);
  if (!body) return fail("Invalid request body.");
  const where = String(body.deskLocation ?? "").trim().slice(0, 160);
  if (!body.id || !where) return fail("Say where the item is now.");
  const row = await getDb().select(cardFields).from(reports).where(and(visibleReport(), eq(reports.id, body.id))).get();
  if (!row) return fail("That case doesn’t exist.", 404);
  if (!me || row.email !== me || row.kind !== "Found") return fail("Only the person who found it can move it.", 403);
  if (row.status === "Returned") return fail("This case is already closed.", 409);

  const moved = await getDb().update(reports).set({ deskLocation: where, status: "At desk" })
    .where(and(eq(reports.id, row.id), ne(reports.status, "Returned"))).returning({ id: reports.id });
  if (!moved.length) return fail("This case is already closed.", 409);
  await logEvent(row.id, "Moved to a new pickup point");
  const approved = await getDb().select({ claimantEmail: claims.claimantEmail }).from(claims).where(and(eq(claims.reportId, row.id), eq(claims.status, "Approved")));
  for (const c of approved) {
    await notify({ email: c.claimantEmail, kind: "pickup", title: `${row.title} has moved`, body: `Collect it here now: ${where}`, reportId: row.id });
  }
  return json({ ok: true });
}

export async function DELETE(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in first.", 401);
  const id = new URL(r.url).searchParams.get("id") ?? "";
  const db = getDb();
  const owned = await db
    .select({ id: reports.id, photo: reports.photo })
    .from(reports)
    .where(and(eq(reports.id, id), eq(reports.email, me)))
    .get();
  if (!owned) return fail("Only the person who posted this can remove it.", 403);
  const evRows = await db.select({ evidence: claims.evidence }).from(claims).where(eq(claims.reportId, id));
  const stillOwner = sql`EXISTS (SELECT 1 FROM reports WHERE id = ${id} AND email = ${me})`;
  const [, , , , deleted] = await db.batch([
    db.delete(claims).where(and(eq(claims.reportId, id), stillOwner)),
    db.update(claims).set({ lostReportId: "" }).where(and(eq(claims.lostReportId, id), stillOwner)),
    db.delete(events).where(and(eq(events.reportId, id), stillOwner)),
    db.delete(notifications).where(and(or(eq(notifications.reportId, id), eq(notifications.forReport, id)), stillOwner)),
    db.delete(reports).where(and(eq(reports.id, id), eq(reports.email, me))).returning({ id: reports.id }),
  ]);
  if (!deleted.length) return fail("Only the person who posted this can remove it.", 403);
  await Promise.allSettled([
    deletePhoto(owned.photo),
    ...evRows.map((e) => deletePhoto(e.evidence)),
  ]);
  return new Response(null, { status: 204 });
}

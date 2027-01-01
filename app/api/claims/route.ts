import { and, eq, inArray, ne, or, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { claims, notifications, reports } from "../../../db/schema";
import { MAX_CLAIM_ATTEMPTS } from "../../../lib/campus";
import { getAppConfig } from "../../../lib/config";
import { ensureDb } from "../../../lib/ensure-db";
import { checkRateLimit } from "../../../lib/rate-limit";
import { isValidJpegDataUrl, readPhotoResponse, savePhoto } from "../../../lib/storage";
import { visibleReport, fail, isAdmin, json, logEvent, notify, pickupCode, readJson, viewer } from "../../../lib/server";

const handoverFields = {
  id: reports.id, title: reports.title, kind: reports.kind, status: reports.status,
  email: reports.email, deskLocation: reports.deskLocation,
};

/** ?evidence=claimId streams an older photo to the finder or to the claimant who sent it. */
export async function GET(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  const id = new URL(r.url).searchParams.get("evidence") ?? "";
  const row = await getDb()
    .select({ evidence: claims.evidence, claimant: claims.claimantEmail, finder: reports.email })
    .from(claims)
    .innerJoin(reports, eq(reports.id, claims.reportId))
    .where(eq(claims.id, id))
    .get();
  if (!row?.evidence || !me || ![row.claimant, row.finder].includes(me)) return new Response(null, { status: 404 });
  return readPhotoResponse(row.evidence, "private,no-store");
}

export async function POST(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in with your institute Google account to claim this.", 401);
  if (!(await checkRateLimit(`claim-post:${me}`, 20, 3_600_000))) {
    return fail("Too many claims submitted this hour. Try again shortly.", 429);
  }
  const cfg = await getAppConfig();
  if ((cfg.settings.maintenanceMode || !cfg.settings.allowClaims) && !isAdmin(me)) {
    return fail(cfg.settings.maintenanceMode ? cfg.settings.maintenanceMessage : "Claims are temporarily paused.", 503);
  }
  const maxAttempts = cfg.settings.maxClaimAttempts || MAX_CLAIM_ATTEMPTS;
  const body = await readJson<{ reportId?: string; answer?: string; lostReportId?: string; action?: string; pickupPoint?: string }>(r);
  if (!body) return fail("Invalid request body.");
  const direct = body.action === "found";
  const point = direct ? String(body.pickupPoint ?? "").trim().slice(0, 160) : "";
  if (direct && !point) return fail("Enter a pickup point.");
  const answer = String(body.answer ?? "").trim().slice(0, 500);
  if (!answer) return fail(direct ? "Describe what you found." : "Describe the hidden detail.");
  const report = await getDb().select(handoverFields).from(reports).where(and(visibleReport(), eq(reports.id, body.reportId ?? ""))).get();
  if (!report || report.kind !== (direct ? "Lost" : "Found")) return fail("That case can’t be claimed.", 404);
  if (report.email === me) return fail("You reported this one, so you can’t claim it.", 403);
  if (report.status === "Returned") return fail("This item is already back with its owner.", 409);

  const lostId = direct ? "" : body.lostReportId || "";
  const db = getDb();
  // Recheck eligibility in the insert, so two clicks cannot open two claims.
  const inserted = await db.run(sql`
    INSERT INTO claims (id, report_id, claimant_email, answer, status, pickup_code, code_used, lost_report_id, pickup_point, created)
    SELECT ${crypto.randomUUID()}, ${report.id}, ${me}, ${answer}, 'Pending', '', 0, ${lostId}, ${point}, ${Date.now()}
    WHERE EXISTS (SELECT 1 FROM reports WHERE id = ${report.id} AND status <> 'Returned')
      AND (${point} = '' OR NOT EXISTS (SELECT 1 FROM claims WHERE status = 'Approved'
        AND (report_id = ${report.id} OR lost_report_id = ${report.id})))
      AND (${lostId} = '' OR EXISTS (
        SELECT 1 FROM reports WHERE id = ${lostId} AND email = ${me} AND kind = 'Lost' AND status <> 'Returned'
      ))
      AND NOT EXISTS (SELECT 1 FROM claims WHERE report_id = ${report.id} AND claimant_email = ${me}
        AND status IN ('Pending', 'NeedsPhoto', 'Approved'))
      AND (SELECT count(*) FROM claims WHERE report_id = ${report.id} AND claimant_email = ${me}) < ${maxAttempts}
  `);
  if (!inserted.meta.changes) {
    const prior = await db.select({ status: claims.status }).from(claims)
      .where(and(eq(claims.reportId, report.id), eq(claims.claimantEmail, me)));
    if (prior.some((c) => c.status !== "Rejected")) return fail("You already have a claim on this item.", 409);
    if (prior.length >= maxAttempts) return fail(`You’ve used all ${maxAttempts} tries on this item.`, 429);
    return fail("That report is no longer available. Refresh and choose an open report.", 409);
  }
  await notify({
    email: report.email,
    kind: "claim",
    title: direct ? `Someone found your ${report.title}` : `New claim on ${report.title}`,
    body: direct ? "Review their private message and pickup point." : "Someone described the hidden detail. Read it and decide.",
    reportId: report.id,
  });
  return json({ ok: true });
}

export async function PATCH(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in first.", 401);
  if (!(await checkRateLimit(`claim-patch:${me}`, 60, 3_600_000))) {
    return fail("Too many claim updates this hour. Try again shortly.", 429);
  }
  const body = (await r.json().catch(() => ({}))) as { id?: string; action?: string; code?: string; photo?: string };
  const claim = await getDb().select({
    id: claims.id, reportId: claims.reportId, status: claims.status, claimantEmail: claims.claimantEmail,
    pickupPoint: claims.pickupPoint, pickupCode: claims.pickupCode, codeUsed: claims.codeUsed, codeChecked: claims.codeChecked, lostReportId: claims.lostReportId,
  }).from(claims).where(eq(claims.id, body.id ?? "")).get();
  const report = claim && (await getDb().select(handoverFields).from(reports).where(eq(reports.id, claim.reportId)).get());
  if (!claim || !report) return fail("That claim doesn’t exist.", 404);
  const db = getDb();
  // The author reviews responses. On lost reports the responder is the finder.
  const direct = report.kind === "Lost";
  const finderEmail = direct ? claim.claimantEmail : report.email;
  const ownerEmail = direct ? report.email : claim.claimantEmail;
  const point = direct ? claim.pickupPoint : report.deskLocation;
  const open = sql`EXISTS (SELECT 1 FROM reports WHERE id = ${report.id} AND status <> 'Returned')`;
  const linkedOpen = claim.lostReportId
    ? sql`EXISTS (SELECT 1 FROM reports WHERE id = ${claim.lostReportId} AND status <> 'Returned')`
    : undefined;
  const current = and(eq(claims.id, claim.id), eq(claims.status, claim.status), open, linkedOpen);
  const change = async (v: Partial<typeof claims.$inferInsert>, guard?: ReturnType<typeof and>) => {
    const changed = await db.update(claims).set(v).where(and(current, guard)).returning({ id: claims.id });
    return changed.length > 0;
  };
  const stale = () => fail("This claim has changed. Refresh the case and try again.", 409);
  const tell = (email: string, kind: "claim" | "pickup", title: string, text: string) =>
    notify({ email, kind, title, body: text, reportId: report.id });

  // Review or verify a pickup
  if (["approve", "reject", "request-photo", "check-code"].includes(body.action ?? "")) {
    if (me !== (body.action === "check-code" ? finderEmail : report.email) ||
        (direct && body.action === "request-photo")) return fail("You can’t do that on this case.", 403);

    if (body.action === "check-code") {
      if (!(await checkRateLimit(`check-code:${claim.id}`, 10, 600_000))) {
        return fail("Too many code attempts on this claim. Wait 10 minutes and try again.", 429);
      }
      const entered = String(body.code ?? "").trim().toUpperCase();
      if (claim.codeChecked || claim.codeUsed) return fail("Rejected. That code has already been used.", 409);
      if (claim.status !== "Approved") return fail("Approve this claim first.", 409);
      if (entered !== claim.pickupCode) return fail("That code doesn’t match. Don’t hand the item over.");
      if (!point.trim()) return fail("Save a pickup point first.", 409);
      const checked = await change({ codeChecked: 1 }, and(
        eq(claims.codeChecked, 0), eq(claims.codeUsed, 0), eq(claims.pickupCode, entered),
        claim.lostReportId ? sql`NOT EXISTS (SELECT 1 FROM claims
          WHERE lost_report_id = ${claim.lostReportId} AND status = 'Approved' AND code_checked = 1)` : undefined
      ));
      if (!checked) return fail("This code is no longer available.", 409);
      await tell(ownerEmail, "pickup", "Your code checked out", `Got your ${report.title}? Confirm it to close the case.`);
      return json({ ok: true, message: "Code is right. Hand it over, then the owner confirms on their phone." });
    }

    if (!["Pending", "NeedsPhoto"].includes(claim.status)) return fail("You’ve already decided on this claim.", 409);
    if (body.action === "request-photo") {
      if (claim.status !== "Pending" || !await change({ status: "NeedsPhoto" })) return stale();
      await tell(claim.claimantEmail, "claim", "The finder asked for an older photo", `Add a photo of your ${report.title} from before you lost it.`);
      return json({ ok: true, message: "Asked for an older photo." });
    }
    if (body.action === "reject") {
      if (!await change({ status: "Rejected" })) return stale();
      if (direct) await tell(finderEmail, "claim", "Response declined", `The owner said this isn’t their ${report.title}.`);
      else await tell(claim.claimantEmail, "claim", "Your claim wasn’t approved", `The finder of ${report.title} couldn’t confirm it’s yours.`);
      return json({ ok: true, message: "Claim declined." });
    }
    if (!point.trim()) return fail("Save a pickup point before approving this claim.", 409);
    // A single approval reserves both the found item and the selected lost report.
    const available = sql`NOT EXISTS (SELECT 1 FROM claims AS other
      WHERE other.status = 'Approved' AND (other.report_id = ${report.id}
        OR other.lost_report_id = ${report.id}
        OR (${claim.lostReportId} <> '' AND (other.lost_report_id = ${claim.lostReportId} OR other.report_id = ${claim.lostReportId}))))`;
    if (!await change({ status: "Approved", pickupCode: pickupCode() }, available)) {
      return fail("This claim changed or one of the reports already has a pickup pass.", 409);
    }
    await logEvent(report.id, "A claim was approved");
    if (direct) {
      await tell(finderEmail, "pickup", "Pickup accepted", `Check the owner’s code before handing over ${report.title}.`);
      return json({ ok: true, message: "Your pickup code is ready." });
    }
    await tell(claim.claimantEmail, "pickup", "It’s yours", `The finder approved your claim on ${report.title}. Your pickup code is ready.`);
    return json({ ok: true, message: "Approved. They can now see the pickup point and their code." });
  }

  // ---- claimant ----
  if (me !== ownerEmail || (direct && body.action === "add-photo")) return fail("Only the person claiming can do that.", 403);
  if (body.action === "add-photo") {
    const photo = String(body.photo ?? "");
    if (claim.status !== "NeedsPhoto") return fail("The finder hasn’t asked for a photo.", 409);
    if (!isValidJpegDataUrl(photo)) return fail("That photo didn’t work. Try another one.");
    const storedEvidence = await savePhoto("evidence", claim.id, photo);
    if (!await change({ evidence: storedEvidence, status: "Pending" })) return stale();
    await tell(report.email, "claim", `Older photo added for ${report.title}`, "Compare it with the item and decide.");
    return json({ ok: true, message: "Sent to the finder." });
  }
  if (body.action === "confirm") {
    if (claim.codeUsed) return fail("This handover is already confirmed.", 409);
    if (claim.status !== "Approved" || !claim.codeChecked) return fail("The finder needs to check your code first.", 409);
    // D1 executes the batch in one transaction. No other pass can survive the handover.
    const linked = [report.id, claim.lostReportId].filter(Boolean);
    const confirmed = sql`EXISTS (SELECT 1 FROM claims WHERE id = ${claim.id} AND status = 'Returned')`;
    const [completed, closed, cancelled] = await db.batch([
      db.update(claims).set({ status: "Returned", codeUsed: 1, pickupCode: "" })
        .where(and(current, eq(claims.codeChecked, 1), eq(claims.codeUsed, 0))).returning({ id: claims.id }),
      db.update(reports).set({ status: "Returned" })
        .where(and(confirmed, inArray(reports.id, linked), ne(reports.status, "Returned"))).returning({ id: reports.id }),
      db.update(claims).set({ status: "Rejected", pickupCode: "", codeUsed: 1 })
        .where(and(confirmed, ne(claims.id, claim.id), inArray(claims.status, ["Pending", "NeedsPhoto", "Approved"]),
          or(inArray(claims.reportId, linked), inArray(claims.lostReportId, linked))))
        .returning({ email: claims.claimantEmail, reportId: claims.reportId }),
      db.update(notifications).set({ read: 1 }).where(and(confirmed, eq(notifications.kind, "match"),
        or(inArray(notifications.forReport, linked), inArray(notifications.reportId, linked)))),
    ]);
    if (!completed.length) return stale();
    for (const row of closed) await logEvent(row.id, "Back with its owner");
    for (const w of cancelled) {
      if (linked.includes(w.reportId)) {
        await tell(w.email, "claim", "This item went to its owner", `${report.title} has been returned to someone else.`);
      } else {
        const other = await db.select({ email: reports.email }).from(reports).where(eq(reports.id, w.reportId)).get();
        if (other) await notify({ email: other.email, kind: "claim", title: "Claim closed", body: "The student recovered their item elsewhere.", reportId: w.reportId });
      }
    }
    await tell(finderEmail, "pickup", "Handover complete", `The owner has their ${report.title}. Thank you.`);
    return json({ ok: true, message: "Case closed. Your code can’t be used again." });
  }
  return fail("Unknown action.");
}

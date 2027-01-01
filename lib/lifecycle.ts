import { and, inArray, lt, sql } from "drizzle-orm";
import { getDb } from "../db";
import { events, notifications, reports } from "../db/schema";
import { ensureDb } from "./ensure-db";
import { notify, visibleReport } from "./server";

const DAY_MS = 86_400_000;
const REMIND_AFTER_DAYS = 7;
const ARCHIVE_AFTER_DAYS = 30;

/**
 * Automated campus report lifecycle:
 * - Open/At desk reports older than 7 days receive a single gentle reminder.
 * - Open/At desk reports older than 30 days are moved to status "Archived" so the live board stays clean.
 */
export async function runLifecycle(now = Date.now()): Promise<{ reminded: number; archived: number }> {
  await ensureDb();
  const db = getDb();

  const archiveCutoff = now - ARCHIVE_AFTER_DAYS * DAY_MS;
  const remindCutoff = now - REMIND_AFTER_DAYS * DAY_MS;

  // 1. Archive items open for 30+ days
  const toArchive = await db
    .select({ id: reports.id, caseCode: reports.caseCode, title: reports.title, email: reports.email, kind: reports.kind })
    .from(reports)
    .where(and(
      visibleReport(),
      inArray(reports.status, ["Open", "At desk"]),
      lt(reports.created, archiveCutoff)
    ));

  let archived = 0;
  for (const r of toArchive) {
    await db.update(reports).set({ status: "Archived" }).where(sql`${reports.id} = ${r.id}`);
    await db.insert(events).values({
      id: crypto.randomUUID(),
      reportId: r.id,
      note: "Auto-archived after 30 days open",
      created: now,
    });
    await notify({
      email: r.email,
      kind: "archive",
      title: `${r.caseCode} archived after 30 days`,
      body: `"${r.title}" moved off the live board. You can still view it on your desk or ask an admin to reopen it.`,
      reportId: r.id,
    });
    archived++;
  }

  // 2. Send a one-time gentle reminder for items open between 7 and 30 days
  const candidates = await db
    .select({ id: reports.id, caseCode: reports.caseCode, title: reports.title, email: reports.email, kind: reports.kind })
    .from(reports)
    .where(and(
      visibleReport(),
      inArray(reports.status, ["Open", "At desk"]),
      lt(reports.created, remindCutoff),
      sql`${reports.created} >= ${archiveCutoff}`
    ));

  let reminded = 0;
  if (candidates.length > 0) {
    const alreadyRows = await db
      .select({ reportId: notifications.reportId })
      .from(notifications)
      .where(and(
        sql`${notifications.kind} = 'reminder'`,
        inArray(notifications.reportId, candidates.map((c) => c.id))
      ));
    const already = new Set(alreadyRows.map((x) => x.reportId));
    for (const r of candidates) {
      if (already.has(r.id)) continue;
      await notify({
        email: r.email,
        kind: "reminder",
        title: r.kind === "Lost" ? `Still looking for ${r.title}?` : `Still holding ${r.title}?`,
        body: `${r.caseCode} has been open for over ${REMIND_AFTER_DAYS} days. Update or remove it from your desk if it’s sorted.`,
        reportId: r.id,
      });
      reminded++;
    }
  }

  return { reminded, archived };
}

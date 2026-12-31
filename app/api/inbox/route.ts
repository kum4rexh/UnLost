import { and, desc, eq, gt, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { notifications } from "../../../db/schema";
import type { Note } from "../../../lib/campus";
import { ensureDb } from "../../../lib/ensure-db";
import { fail, json, viewer } from "../../../lib/server";

const toNote = (n: typeof notifications.$inferSelect): Note => ({
  id: n.id, kind: n.kind, title: n.title, body: n.body, reportId: n.reportId, read: n.read === 1, created: n.created,
});

export async function GET(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in first.", 401);

  const sinceRaw = new URL(r.url).searchParams.get("since");
  const since = sinceRaw !== null ? Number(sinceRaw) : NaN;
  const db = getDb();

  // Incremental cursor mode: returns only alerts newer than `since` plus current unread count
  if (Number.isFinite(since) && since >= 0) {
    const [rows, unreadRow] = await Promise.all([
      db
        .select()
        .from(notifications)
        .where(and(eq(notifications.email, me), gt(notifications.created, Math.floor(since))))
        .orderBy(desc(notifications.created))
        .limit(40),
      db
        .select({ c: sql<number>`count(*)` })
        .from(notifications)
        .where(and(eq(notifications.email, me), eq(notifications.read, 0)))
        .get(),
    ]);
    return json({ notes: rows.map(toNote), unread: unreadRow?.c ?? 0, serverTime: Date.now() });
  }

  const rows = await db
    .select()
    .from(notifications)
    .where(eq(notifications.email, me))
    .orderBy(desc(notifications.created))
    .limit(40);
  return json(rows.map(toNote));
}

/** Marks one alert read, or all of them when no id is given. */
export async function PATCH(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in first.", 401);
  const { id } = (await r.json().catch(() => ({}))) as { id?: string };
  const mine = eq(notifications.email, me);
  await getDb().update(notifications).set({ read: 1 }).where(id ? and(mine, eq(notifications.id, id)) : mine);
  return json({ ok: true });
}

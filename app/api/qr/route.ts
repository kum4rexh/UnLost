import { and, desc, eq, gt, notInArray, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { qrAlerts, qrTags } from "../../../db/schema";
import type { TagView } from "../../../lib/campus";
import { getAppConfig } from "../../../lib/config";
import { ensureDb } from "../../../lib/ensure-db";
import { checkRateLimit, clientIp } from "../../../lib/rate-limit";
import { demoSignIn, fail, isAdmin, json, notify, randomFrom, readJson, viewer } from "../../../lib/server";
import { isValidJpegDataUrl, readPhotoResponse } from "../../../lib/storage";

const visibleTag = () => (demoSignIn() ? undefined : notInArray(qrTags.id, ["tag-kx-7f9a", "tag-kx-2b4d"]));

const cleanText = (v: unknown, max: number) =>
  String(v ?? "")
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);

/** ?token= is the public scan page and reveals nothing about the owner. Otherwise lists the viewer's tags. */
export async function GET(r: Request) {
  await ensureDb();
  const params = new URL(r.url).searchParams;
  const token = params.get("token");
  if (token !== null) {
    if (!(await checkRateLimit(`qr-view:${clientIp(r)}`, 60, 60_000))) {
      return fail("Too many tag lookups. Wait a moment and try again.", 429);
    }
    const tag = token ? await getDb().select().from(qrTags).where(and(visibleTag(), eq(qrTags.token, token))).get() : undefined;
    if (!tag) return fail("This tag isn’t registered.", 404);
    return json({ label: tag.active ? tag.label : "", tagCode: tag.tagCode, active: tag.active === 1 });
  }

  const me = await viewer(r);
  if (!me) return fail("Sign in first.", 401);

  const alertPhotoId = params.get("alertPhoto");
  if (alertPhotoId !== null) {
    const row = await getDb()
      .select({ photo: qrAlerts.photo })
      .from(qrAlerts)
      .innerJoin(qrTags, eq(qrTags.id, qrAlerts.tagId))
      .where(and(eq(qrAlerts.id, alertPhotoId), eq(qrTags.ownerEmail, me)))
      .get();
    if (!row?.photo) return new Response(null, { status: 404 });
    return readPhotoResponse(row.photo, "private, max-age=3600");
  }

  const tags = await getDb().select().from(qrTags).where(and(visibleTag(), eq(qrTags.ownerEmail, me))).orderBy(desc(qrTags.created));
  const scans = await getDb()
    .select({
      id: qrAlerts.id,
      tagId: qrAlerts.tagId,
      location: qrAlerts.location,
      zone: qrAlerts.zone,
      contact: qrAlerts.contact,
      hasPhoto: sql<number>`${qrAlerts.photo} <> ''`.as("has_photo"),
      created: qrAlerts.created,
    })
    .from(qrAlerts)
    .innerJoin(qrTags, eq(qrTags.id, qrAlerts.tagId))
    .where(and(visibleTag(), eq(qrTags.ownerEmail, me)))
    .orderBy(desc(qrAlerts.created));
  const out: TagView[] = tags.map((t) => ({
    id: t.id,
    tagCode: t.tagCode,
    token: t.token,
    label: t.label,
    active: t.active === 1,
    scans: scans
      .filter((s) => s.tagId === t.id)
      .slice(0, 5)
      .map(({ id, location, zone, contact, hasPhoto, created }) => ({
        id,
        location,
        zone: zone || undefined,
        contact: contact || undefined,
        hasPhoto: hasPhoto === 1,
        created,
      })),
  }));
  return json(out);
}

export async function POST(r: Request) {
  await ensureDb();
  const body = await readJson<{
    action?: string;
    label?: string;
    labels?: unknown;
    token?: string;
    location?: string;
    zone?: string;
    contact?: string;
    photo?: string;
  }>(r);
  if (!body) return fail("Invalid request body.");

  const cfg = await getAppConfig();
  if (body.action === "alert") {
    if (!(await checkRateLimit(`qr-scan:${clientIp(r)}`, 15, 60_000))) {
      return fail("Too many scans from this connection. Wait a moment and retry.", 429);
    }
    const location = cleanText(body.location, 240);
    if (location.length < 3) {
      return fail("Write a short message about where you found it (at least 3 characters).");
    }
    const zone = cleanText(body.zone, 60);
    const contact = cleanText(body.contact, 100);
    const rawPhoto = typeof body.photo === "string" ? body.photo : "";
    if (rawPhoto && !isValidJpegDataUrl(rawPhoto, 600_000)) {
      return fail("Photo must be a valid JPEG image under 450 KB.");
    }

    const tag = await getDb().select().from(qrTags).where(and(visibleTag(), eq(qrTags.token, body.token ?? ""))).get();
    if (!tag || !body.token) return fail("This tag isn’t registered.", 404);
    if (!tag.active) return fail("The owner has switched this tag off, so no alert was sent.", 403);
    const recent = await getDb()
      .select({ id: qrAlerts.id })
      .from(qrAlerts)
      .where(and(eq(qrAlerts.tagId, tag.id), gt(qrAlerts.created, Date.now() - 60_000)))
      .get();
    if (recent) return fail("The owner was alerted a moment ago. They’re on it.", 429);

    await getDb().insert(qrAlerts).values({
      id: crypto.randomUUID(),
      tagId: tag.id,
      tagCode: tag.tagCode,
      location,
      zone,
      contact,
      photo: rawPhoto,
      created: Date.now(),
    });

    const extras = [
      zone ? `Area: ${zone}` : "",
      contact ? `Contact: ${contact}` : "",
      rawPhoto ? "Photo attached on /tags" : "",
    ].filter(Boolean);
    const noteBody = extras.length ? `${location} · ${extras.join(" · ")}` : location;
    await notify({ email: tag.ownerEmail, kind: "tag", title: `Someone scanned your ${tag.label} tag`, body: noteBody });
    return json({ ok: true, sentAt: Date.now() });
  }

  const me = await viewer(r);
  if (!me) return fail("Sign in with your institute Google account to make a tag.", 401);
  if ((cfg.settings.maintenanceMode || !cfg.settings.allowQrTags) && !isAdmin(me)) {
    return fail(cfg.settings.maintenanceMode ? cfg.settings.maintenanceMessage : "New QR tags are paused right now.", 503);
  }
  if (!(await checkRateLimit(`qr-register:${me}`, cfg.settings.rateLimitQrPerHour, 3_600_000))) {
    return fail("You’ve created quite a few tags this hour. Try again shortly.", 429);
  }
  if (body.action === "batch-register") {
    const rawLabels = Array.isArray((body as { labels?: unknown }).labels) ? ((body as { labels?: unknown[] }).labels ?? []) : [];
    const requested = [...new Set(rawLabels.map((x) => String(x ?? "").trim().slice(0, 50)).filter(Boolean))].slice(0, 10);
    if (!requested.length) return fail("Add at least one label.");
    const existing = await getDb()
      .select({ label: qrTags.label })
      .from(qrTags)
      .where(and(eq(qrTags.ownerEmail, me), eq(qrTags.active, 1)));
    const have = new Set(existing.map((e) => e.label.toLowerCase()));
    const fresh = requested.filter((lbl) => !have.has(lbl.toLowerCase()));
    if (!fresh.length) return json({ ok: true, created: 0, skipped: requested.length });
    const now = Date.now();
    const inserts = fresh.map((lbl) =>
      getDb().insert(qrTags).values({
        id: crypto.randomUUID(),
        tagCode: `KX-${randomFrom("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 4)}`,
        token: randomFrom("0123456789abcdefghijklmnopqrstuvwxyz", 20),
        label: lbl,
        ownerEmail: me,
        active: 1,
        created: now,
      })
    );
    await getDb().batch([inserts[0], ...inserts.slice(1)]);
    return json({ ok: true, created: fresh.length, skipped: requested.length - fresh.length });
  }
  const label = String(body.label ?? "").trim().slice(0, 50);
  if (!label) return fail("Name the item this tag is for.");
  await getDb().insert(qrTags).values({
    id: crypto.randomUUID(),
    tagCode: `KX-${randomFrom("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 4)}`,
    token: randomFrom("0123456789abcdefghijklmnopqrstuvwxyz", 20),
    label,
    ownerEmail: me,
    active: 1,
    created: Date.now(),
  });
  return json({ ok: true });
}

export async function PATCH(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in first.", 401);
  const body = await readJson<{ id?: string; active?: boolean }>(r);
  if (!body) return fail("Invalid request body.");
  const done = await getDb()
    .update(qrTags)
    .set({ active: body.active ? 1 : 0 })
    .where(and(eq(qrTags.id, body.id ?? ""), eq(qrTags.ownerEmail, me)))
    .returning({ id: qrTags.id });
  return done.length ? json({ ok: true }) : fail("That isn’t your tag.", 403);
}

import { env, waitUntil } from "cloudflare:workers";
import { desc, eq, inArray, ne, or, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import {
  adminAudit,
  appSettings,
  caseCounter,
  claims,
  customCategories,
  customZones,
  events,
  notifications,
  pushSubscriptions,
  qrAlerts,
  qrTags,
  rateLimits,
  reports,
  sessions,
  stamps,
  users,
} from "../../../db/schema";
import { CATEGORIES, INSTITUTE_EMAIL, ZONES } from "../../../lib/campus";
import {
  deleteCustomCategory,
  deleteCustomZone,
  getAppConfig,
  invalidateConfigCache,
  resetAllSettings,
  saveSettingsPatch,
  upsertCustomCategory,
  upsertCustomZone,
} from "../../../lib/config";
import { ADMIN_PRESETS, getPresetResetPatch, slugId, type AppSettings } from "../../../lib/config-shared";
import { ensureDb, SCHEMA_VERSION_KEY } from "../../../lib/ensure-db";
import { firebaseReady } from "../../../lib/firebase-config";
import { runLifecycle } from "../../../lib/lifecycle";
import { canPush, sendPushBatch } from "../../../lib/push";
import { checkRateLimit } from "../../../lib/rate-limit";
import { getSandboxCounts, resetSandboxData, seedSandboxSamples } from "../../../lib/sandbox-ops";
import { canMail, COOKIE, demoSignIn, fail, getAdminEmails, isAdmin, json, notify, randomFrom, sha256, viewer } from "../../../lib/server";
import { deletePhoto } from "../../../lib/storage";

async function logAudit(adminEmail: string, action: string, summary: string) {
  try {
    await getDb().insert(adminAudit).values({
      id: crypto.randomUUID(),
      adminEmail,
      action,
      summary: summary.slice(0, 200),
      created: Date.now(),
    });
  } catch {
    // Audit logging never blocks admin actions
  }
}

async function requireAdmin(r: Request): Promise<string | Response> {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in with an authorized admin Gmail account first.", 401);
  if (!isAdmin(me)) return fail("Access restricted to authorized UnLost admins only.", 403);
  return me;
}

async function deleteReportsWithDeps(ids: string[]) {
  if (!ids.length) return 0;
  const db = getDb();
  const [repPhotos, evPhotos] = await Promise.all([
    db.select({ photo: reports.photo }).from(reports).where(inArray(reports.id, ids)),
    db.select({ evidence: claims.evidence }).from(claims).where(inArray(claims.reportId, ids)),
  ]);
  await db.batch([
    db.delete(claims).where(inArray(claims.reportId, ids)),
    db.update(claims).set({ lostReportId: "" }).where(inArray(claims.lostReportId, ids)),
    db.delete(events).where(inArray(events.reportId, ids)),
    db.delete(notifications).where(or(inArray(notifications.reportId, ids), inArray(notifications.forReport, ids))),
    db.delete(reports).where(inArray(reports.id, ids)),
  ]);
  await Promise.allSettled([
    ...repPhotos.map((p) => deletePhoto(p.photo)),
    ...evPhotos.map((e) => deletePhoto(e.evidence)),
  ]);
  return ids.length;
}

async function loadCounts() {
  const db = getDb();
  const [rep, cl, tags, alerts, notes, evs, st, us, sess, subs, rl, cats, zs] = await Promise.all([
    db.select({
      total: sql<number>`count(*)`,
      lost: sql<number>`coalesce(sum(case when ${reports.kind} = 'Lost' then 1 else 0 end), 0)`,
      found: sql<number>`coalesce(sum(case when ${reports.kind} = 'Found' then 1 else 0 end), 0)`,
      open: sql<number>`coalesce(sum(case when ${reports.status} <> 'Returned' then 1 else 0 end), 0)`,
      returned: sql<number>`coalesce(sum(case when ${reports.status} = 'Returned' then 1 else 0 end), 0)`,
      seeded: sql<number>`coalesce(sum(case when ${reports.owner} = 'admin-seed' then 1 else 0 end), 0)`,
    }).from(reports).get(),
    db.select({ c: sql<number>`count(*)` }).from(claims).get(),
    db.select({ c: sql<number>`count(*)` }).from(qrTags).get(),
    db.select({ c: sql<number>`count(*)` }).from(qrAlerts).get(),
    db.select({ c: sql<number>`count(*)` }).from(notifications).get(),
    db.select({ c: sql<number>`count(*)` }).from(events).get(),
    db.select({ c: sql<number>`count(*)` }).from(stamps).get(),
    db.select({ c: sql<number>`count(*)` }).from(users).get(),
    db.select({ c: sql<number>`count(*)` }).from(sessions).get(),
    db.select({ c: sql<number>`count(*)` }).from(pushSubscriptions).get(),
    db.select({ c: sql<number>`count(*)` }).from(rateLimits).get(),
    db.select({ c: sql<number>`count(*)` }).from(customCategories).get(),
    db.select({ c: sql<number>`count(*)` }).from(customZones).get(),
  ]);
  const counter = await db.select({ last: caseCounter.last }).from(caseCounter).where(eq(caseCounter.id, 1)).get();
  return {
    reports: rep?.total ?? 0,
    lost: rep?.lost ?? 0,
    found: rep?.found ?? 0,
    open: rep?.open ?? 0,
    returned: rep?.returned ?? 0,
    seeded: rep?.seeded ?? 0,
    claims: cl?.c ?? 0,
    qrTags: tags?.c ?? 0,
    qrAlerts: alerts?.c ?? 0,
    notifications: notes?.c ?? 0,
    events: evs?.c ?? 0,
    stamps: st?.c ?? 0,
    users: us?.c ?? 0,
    sessions: sess?.c ?? 0,
    pushSubscriptions: subs?.c ?? 0,
    rateLimits: rl?.c ?? 0,
    customCategories: cats?.c ?? 0,
    customZones: zs?.c ?? 0,
    caseCounter: counter?.last ?? 0,
  };
}

export async function GET(r: Request) {
  const me = await requireAdmin(r);
  if (me instanceof Response) return me;

  const view = new URL(r.url).searchParams.get("view") ?? "overview";
  const db = getDb();

  if (view === "csv") {
    const repRows = await db.select({
      caseCode: reports.caseCode, kind: reports.kind, status: reports.status, title: reports.title,
      category: reports.category, place: reports.place, date: reports.date, timeApprox: reports.timeApprox,
      email: reports.email, deskLocation: reports.deskLocation, created: reports.created,
    }).from(reports).orderBy(desc(reports.created));
    const esc = (v: unknown) => {
      const s = String(v ?? "");
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replaceAll('"', '""')}"`;
    };
    const header = ["caseCode", "kind", "status", "title", "category", "place", "date", "timeApprox", "email", "deskLocation", "createdAt"].join(",");
    const lines = repRows.map((x) => [
      x.caseCode, x.kind, x.status, x.title, x.category, x.place, x.date, x.timeApprox, x.email, x.deskLocation, new Date(x.created).toISOString(),
    ].map(esc).join(","));
    return new Response([header, ...lines].join("\n"), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="unlost-reports-${new Date().toISOString().slice(0, 10)}.csv"`,
        "Cache-Control": "no-store",
      },
    });
  }

  if (view === "export") {
    const [repRows, clRows, tagRows, alertRows, noteRows, evRows, stRows, userRows, setRows, catRows, zoneRows] =
      await Promise.all([
        db.select({
          id: reports.id, caseCode: reports.caseCode, owner: reports.owner, title: reports.title,
          category: reports.category, place: reports.place, zone: reports.zone, zones: reports.zones,
          kind: reports.kind, date: reports.date, timeApprox: reports.timeApprox, details: reports.details,
          hiddenClue: reports.hiddenClue, deskLocation: reports.deskLocation, route: reports.route,
          email: reports.email, status: reports.status, created: reports.created,
          hasPhoto: sql<number>`${reports.photo} <> ''`,
        }).from(reports).orderBy(desc(reports.created)),
        db.select({
          id: claims.id, reportId: claims.reportId, claimantEmail: claims.claimantEmail,
          answer: claims.answer, status: claims.status, pickupCode: claims.pickupCode,
          codeUsed: claims.codeUsed, codeChecked: claims.codeChecked, lostReportId: claims.lostReportId,
          created: claims.created, hasEvidence: sql<number>`${claims.evidence} <> ''`,
        }).from(claims).orderBy(desc(claims.created)),
        db.select().from(qrTags).orderBy(desc(qrTags.created)),
        db.select().from(qrAlerts).orderBy(desc(qrAlerts.created)),
        db.select().from(notifications).orderBy(desc(notifications.created)),
        db.select().from(events).orderBy(desc(events.created)),
        db.select().from(stamps).orderBy(desc(stamps.created)),
        db.select().from(users),
        db.select().from(appSettings),
        db.select().from(customCategories),
        db.select().from(customZones),
      ]);
    return new Response(
      JSON.stringify(
        {
          exportedAt: new Date().toISOString(),
          exportedBy: me,
          note: "Binary photos are omitted from JSON backup; metadata and flags are preserved.",
          reports: repRows,
          claims: clRows,
          qrTags: tagRows,
          qrAlerts: alertRows,
          notifications: noteRows,
          events: evRows,
          stamps: stRows,
          users: userRows,
          appSettings: setRows,
          customCategories: catRows,
          customZones: zoneRows,
        },
        null,
        2
      ),
      {
        headers: {
          "Content-Type": "application/json",
          "Content-Disposition": `attachment; filename="unlost-backup-${new Date().toISOString().slice(0, 10)}.json"`,
          "Cache-Control": "no-store",
        },
      }
    );
  }

  const [counts, config, reportRows, claimRows, tagRows, noteRows, alertRows, eventRows, userRows, pushRows, auditRows] =
    await Promise.all([
      loadCounts(),
      getAppConfig(),
      db.select({
        id: reports.id, caseCode: reports.caseCode, owner: reports.owner, title: reports.title,
        category: reports.category, place: reports.place, zone: reports.zone, zones: reports.zones,
        kind: reports.kind, date: reports.date, timeApprox: reports.timeApprox, details: reports.details,
        hiddenClue: reports.hiddenClue, deskLocation: reports.deskLocation, email: reports.email,
        status: reports.status, created: reports.created,
        hasPhoto: sql<number>`${reports.photo} <> ''`,
      }).from(reports).orderBy(desc(reports.created)).limit(150),
      db.select({
        id: claims.id, reportId: claims.reportId, claimantEmail: claims.claimantEmail,
        answer: claims.answer, status: claims.status, pickupCode: claims.pickupCode,
        codeUsed: claims.codeUsed, codeChecked: claims.codeChecked, created: claims.created,
      }).from(claims).orderBy(desc(claims.created)).limit(100),
      db.select().from(qrTags).orderBy(desc(qrTags.created)).limit(100),
      db.select().from(notifications).orderBy(desc(notifications.created)).limit(80),
      db.select().from(qrAlerts).orderBy(desc(qrAlerts.created)).limit(80),
      db.select().from(events).orderBy(desc(events.created)).limit(80),
      db.select().from(users).limit(200),
      db.select({ email: pushSubscriptions.email }).from(pushSubscriptions),
      db.select().from(adminAudit).orderBy(desc(adminAudit.created)).limit(60).catch(() => []),
    ]);

  const pushEmails = new Set(pushRows.map((p) => p.email));
  const reportsByEmail = new Map<string, number>();
  const claimsByEmail = new Map<string, number>();
  const rejectedByEmail = new Map<string, number>();
  for (const x of reportRows) reportsByEmail.set(x.email, (reportsByEmail.get(x.email) ?? 0) + 1);
  for (const c of claimRows) {
    claimsByEmail.set(c.claimantEmail, (claimsByEmail.get(c.claimantEmail) ?? 0) + 1);
    if (c.status === "Rejected") rejectedByEmail.set(c.claimantEmail, (rejectedByEmail.get(c.claimantEmail) ?? 0) + 1);
  }

  const testCounts = await getSandboxCounts();
  return json({
    me,
    admins: getAdminEmails(),
    counts,
    testCounts,
    env: {
      pushEnabled: canPush(),
      mailEnabled: canMail(),
      storageMode: env.BUCKET ? "R2 Bucket" : "D1 Inline (Free / Card-free)",
      firebaseReady,
      demoMode: demoSignIn(),
      dbBound: Boolean(env.DB),
    },
    config,
    reports: reportRows,
    claims: claimRows,
    tags: tagRows,
    notifications: noteRows,
    qrAlerts: alertRows,
    events: eventRows,
    audit: auditRows,
    users: userRows.map((u) => {
      const rejectedClaims = rejectedByEmail.get(u.email) ?? 0;
      return {
        email: u.email,
        name: u.name,
        isAdmin: isAdmin(u.email),
        reports: reportsByEmail.get(u.email) ?? 0,
        claims: claimsByEmail.get(u.email) ?? 0,
        rejectedClaims,
        flagged: rejectedClaims >= 2,
        push: pushEmails.has(u.email),
      };
    }).sort((a, b) => Number(b.flagged) - Number(a.flagged) || b.rejectedClaims - a.rejectedClaims),
  });
}

export async function POST(r: Request) {
  const me = await requireAdmin(r);
  if (me instanceof Response) return me;
  if (!(await checkRateLimit(`admin:${me}`, 120, 60_000))) {
    return fail("Too many admin requests in a minute. Wait a moment and retry.", 429);
  }

  const b = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  const action = String(b.action ?? "");
  const db = getDb();

  if (action === "restore-config") {
    const raw = (b.backup && typeof b.backup === "object" ? b.backup : {}) as Record<string, unknown>;
    const patch: Partial<Record<keyof AppSettings, unknown>> = {};
    if (Array.isArray(raw.appSettings)) {
      for (const row of raw.appSettings) {
        if (!row || typeof row !== "object") continue;
        const k = String((row as { key?: unknown }).key ?? "") as keyof AppSettings;
        const v = String((row as { value?: unknown }).value ?? "");
        if (!k || !v) continue;
        try { patch[k] = JSON.parse(v); } catch { /* skip malformed row */ }
      }
    }
    if (Object.keys(patch).length) await saveSettingsPatch(patch);
    if (Array.isArray(raw.customCategories)) {
      for (const c of raw.customCategories.slice(0, 60)) {
        if (!c || typeof c !== "object") continue;
        const rec = c as Record<string, unknown>;
        const id = slugId(String(rec.id ?? ""));
        const label = String(rec.label ?? "").trim().slice(0, 40);
        if (!id || !label || CATEGORIES.some((x) => x.id === id)) continue;
        await upsertCustomCategory({ id, label, keywords: String(rec.keywords ?? "").slice(0, 300), enabled: rec.enabled !== 0 && rec.enabled !== false });
      }
    }
    if (Array.isArray(raw.customZones)) {
      for (const z of raw.customZones.slice(0, 60)) {
        if (!z || typeof z !== "object") continue;
        const rec = z as Record<string, unknown>;
        const id = slugId(String(rec.id ?? ""));
        const label = String(rec.label ?? "").trim().slice(0, 48);
        if (!id || !label || ZONES.some((x) => x.id === id)) continue;
        await upsertCustomZone({ id, label, words: String(rec.words ?? "").slice(0, 300), isMain: Boolean(rec.isMain), enabled: rec.enabled !== 0 && rec.enabled !== false });
      }
    }
    await logAudit(me, "restore-config", `Restored ${Object.keys(patch).length} settings from JSON backup`);
    return json({ ok: true, config: await getAppConfig() });
  }

  if (action === "save-settings") {
    const patch = (b.patch && typeof b.patch === "object" ? b.patch : {}) as Partial<Record<keyof AppSettings, unknown>>;
    const settings = await saveSettingsPatch(patch);
    const keys = Object.keys(patch).join(", ") || "settings";
    await logAudit(me, "save-settings", `Updated ${keys}`);
    return json({ ok: true, settings, publishedAt: settings.lastPublishedAt });
  }

  if (action === "apply-preset") {
    const preset = ADMIN_PRESETS.find((p) => p.id === String(b.presetId ?? ""));
    if (!preset) return fail("Unknown preset.");
    const settings = await saveSettingsPatch(preset.patch);
    await logAudit(me, "apply-preset", `Applied preset: ${preset.label}`);
    return json({ ok: true, preset: preset.label, settings, publishedAt: settings.lastPublishedAt });
  }

  if (action === "clear-preset") {
    const presetId = typeof b.presetId === "string" && b.presetId ? b.presetId : undefined;
    if (presetId && !ADMIN_PRESETS.some((p) => p.id === presetId)) return fail("Unknown preset.");
    const patch = getPresetResetPatch(presetId);
    const settings = await saveSettingsPatch(patch);
    const presetLabel = presetId ? (ADMIN_PRESETS.find((p) => p.id === presetId)?.label ?? presetId) : "all active presets";
    await logAudit(me, "clear-preset", `Turned off preset: ${presetLabel}`);
    return json({ ok: true, preset: presetLabel, settings, publishedAt: settings.lastPublishedAt });
  }

  if (action === "reset-settings") {
    const settings = await resetAllSettings();
    await logAudit(me, "reset-settings", "Reset all settings to defaults");
    return json({ ok: true, settings });
  }

  if (action === "bulk-reports") {
    const ids = Array.isArray(b.reportIds) ? b.reportIds.map(String).filter(Boolean).slice(0, 150) : [];
    const op = String(b.op ?? "");
    if (!ids.length) return fail("Select at least one report.");
    if (op === "delete") {
      const removed = await deleteReportsWithDeps(ids);
      await logAudit(me, "bulk-delete", `Deleted ${removed} selected reports`);
      return json({ ok: true, removed });
    }
    if (["Open", "At desk", "Returned", "Archived"].includes(op)) {
      await db.update(reports).set({ status: op }).where(inArray(reports.id, ids));
      await logAudit(me, "bulk-status", `Set ${ids.length} reports to ${op}`);
      return json({ ok: true, updated: ids.length });
    }
    return fail("Unknown bulk operation.");
  }

  if (action === "update-claim") {
    const id = String(b.id ?? "");
    const status = String(b.status ?? "");
    if (!id) return fail("Missing claim ID.");
    const set: Partial<typeof claims.$inferInsert> = {};
    if (["Pending", "NeedsPhoto", "Approved", "Rejected", "Returned"].includes(status)) set.status = status;
    if (typeof b.codeChecked === "boolean") set.codeChecked = b.codeChecked ? 1 : 0;
    if (status === "Rejected" || status === "Returned") set.codeUsed = 1;
    if (status === "Pending") { set.codeUsed = 0; set.codeChecked = 0; }
    if (!Object.keys(set).length) return fail("Nothing to update.");
    const updated = await db.update(claims).set(set).where(eq(claims.id, id)).returning({ id: claims.id });
    if (!updated.length) return fail("Claim not found.", 404);
    await logAudit(me, "update-claim", `Updated claim ${id.slice(0, 8)} → ${status || "checked"}`);
    return json({ ok: true });
  }

  if (action === "create-tag") {
    const label = String(b.label ?? "").trim().slice(0, 50);
    if (!label) return fail("Give the QR tag a label.");
    const requestedOwner = String(b.ownerEmail ?? me).trim().toLowerCase();
    const ownerEmail = INSTITUTE_EMAIL.test(requestedOwner) ? requestedOwner : me;
    const tagCode = `KX-${randomFrom("ABCDEFGHJKLMNPQRSTUVWXYZ23456789", 4)}`;
    const token = randomFrom("0123456789abcdefghijklmnopqrstuvwxyz", 20);
    await db.insert(qrTags).values({
      id: crypto.randomUUID(),
      tagCode,
      token,
      label,
      ownerEmail,
      active: 1,
      created: Date.now(),
    });
    await logAudit(me, "create-tag", `Created QR tag ${tagCode} (${label})`);
    return json({ ok: true, tagCode, token });
  }

  if (action === "upsert-category") {
    const label = String(b.label ?? "").trim().slice(0, 40);
    const id = slugId(String(b.id ?? label));
    if (!id || !label) return fail("Provide a valid category name.");
    if (CATEGORIES.some((c) => c.id === id)) return fail("That ID matches a built-in category.");
    const keywords = String(b.keywords ?? "").trim().slice(0, 300);
    await upsertCustomCategory({ id, label, keywords, enabled: b.enabled !== false });
    await logAudit(me, "upsert-category", `Saved category ${label} (${id})`);
    return json({ ok: true, id, config: await getAppConfig() });
  }

  if (action === "delete-category") {
    const id = String(b.id ?? "").trim();
    if (!id) return fail("Missing category ID.");
    if (CATEGORIES.some((c) => c.id === id)) return fail("Built-in categories can be hidden, not deleted.");
    await deleteCustomCategory(id);
    await logAudit(me, "delete-category", `Deleted category ${id}`);
    return json({ ok: true, config: await getAppConfig() });
  }

  if (action === "toggle-category") {
    const id = String(b.id ?? "").trim();
    const enabled = Boolean(b.enabled);
    const cfg = await getAppConfig();
    if (CATEGORIES.some((c) => c.id === id)) {
      if (id === "other" && !enabled) return fail("The fallback 'Something else' category must stay enabled.");
      const next = new Set(cfg.settings.hiddenCategories);
      if (enabled) next.delete(id);
      else next.add(id);
      await saveSettingsPatch({ hiddenCategories: [...next] });
    } else {
      await db.update(customCategories).set({ enabled: enabled ? 1 : 0 }).where(eq(customCategories.id, id));
    }
    await logAudit(me, "toggle-category", `${enabled ? "Enabled" : "Disabled"} category ${id}`);
    return json({ ok: true, config: await getAppConfig() });
  }

  if (action === "upsert-zone") {
    const label = String(b.label ?? "").trim().slice(0, 48);
    const id = slugId(String(b.id ?? label));
    if (!id || !label) return fail("Provide a valid zone name.");
    if (ZONES.some((z) => z.id === id)) return fail("That ID matches a built-in zone.");
    const words = String(b.words ?? "").trim().slice(0, 300);
    await upsertCustomZone({ id, label, words, isMain: Boolean(b.isMain), enabled: b.enabled !== false });
    await logAudit(me, "upsert-zone", `Saved zone ${label} (${id})`);
    return json({ ok: true, id, config: await getAppConfig() });
  }

  if (action === "delete-zone") {
    const id = String(b.id ?? "").trim();
    if (!id) return fail("Missing zone ID.");
    if (ZONES.some((z) => z.id === id)) return fail("Built-in zones can be hidden, not deleted.");
    await deleteCustomZone(id);
    await logAudit(me, "delete-zone", `Deleted zone ${id}`);
    return json({ ok: true, config: await getAppConfig() });
  }

  if (action === "toggle-zone") {
    const id = String(b.id ?? "").trim();
    const enabled = Boolean(b.enabled);
    const cfg = await getAppConfig();
    if (ZONES.some((z) => z.id === id)) {
      const next = new Set(cfg.settings.hiddenZones);
      if (enabled) next.delete(id);
      else next.add(id);
      await saveSettingsPatch({ hiddenZones: [...next] });
    } else {
      await db.update(customZones).set({ enabled: enabled ? 1 : 0 }).where(eq(customZones.id, id));
    }
    await logAudit(me, "toggle-zone", `${enabled ? "Enabled" : "Disabled"} zone ${id}`);
    return json({ ok: true, config: await getAppConfig() });
  }

  if (action === "update-report") {
    const id = String(b.id ?? "");
    const status = String(b.status ?? "");
    if (!id) return fail("Missing report ID.");
    const set: Partial<typeof reports.$inferInsert> = {};
    if (["Open", "At desk", "Returned", "Archived"].includes(status)) set.status = status;
    if (typeof b.title === "string" && b.title.trim()) set.title = b.title.trim().slice(0, 80);
    if (typeof b.details === "string") set.details = b.details.trim().slice(0, 600);
    if (typeof b.place === "string" && b.place.trim()) set.place = b.place.trim().slice(0, 80);
    if (typeof b.deskLocation === "string") set.deskLocation = b.deskLocation.trim().slice(0, 160);
    if (typeof b.hiddenClue === "string") set.hiddenClue = b.hiddenClue.trim().slice(0, 200);
    if (typeof b.category === "string" && b.category.trim()) set.category = b.category.trim().slice(0, 40);
    if (!Object.keys(set).length) return fail("Nothing to update.");
    const updated = await db.update(reports).set(set).where(eq(reports.id, id)).returning({ id: reports.id });
    if (!updated.length) return fail("Report not found.", 404);
    await logAudit(me, "update-report", `Edited report ${id.slice(0, 8)} (${Object.keys(set).join(", ")})`);
    return json({ ok: true });
  }

  if (action === "delete-report") {
    const id = String(b.id ?? "");
    if (!id) return fail("Missing report ID.");
    const removed = await deleteReportsWithDeps([id]);
    await logAudit(me, "delete-report", `Deleted report ${id.slice(0, 8)}`);
    return json({ ok: true, removed });
  }

  if (action === "delete-claim") {
    const id = String(b.id ?? "");
    if (!id) return fail("Missing claim ID.");
    const row = await db.select({ evidence: claims.evidence }).from(claims).where(eq(claims.id, id)).get();
    await db.delete(claims).where(eq(claims.id, id));
    if (row?.evidence) await deletePhoto(row.evidence);
    await logAudit(me, "delete-claim", `Deleted claim ${id.slice(0, 8)}`);
    return json({ ok: true });
  }

  if (action === "delete-tag") {
    const id = String(b.id ?? "");
    if (!id) return fail("Missing tag ID.");
    await db.batch([
      db.delete(qrAlerts).where(eq(qrAlerts.tagId, id)),
      db.delete(qrTags).where(eq(qrTags.id, id)),
    ]);
    await logAudit(me, "delete-tag", `Deleted QR tag ${id.slice(0, 8)}`);
    return json({ ok: true });
  }

  if (action === "toggle-tag") {
    const id = String(b.id ?? "");
    const active = Boolean(b.active);
    await db.update(qrTags).set({ active: active ? 1 : 0 }).where(eq(qrTags.id, id));
    await logAudit(me, "toggle-tag", `${active ? "Enabled" : "Disabled"} QR tag ${id.slice(0, 8)}`);
    return json({ ok: true });
  }

  if (action === "send-test-alert") {
    const target = String(b.target ?? "me");
    const title = String(b.title ?? "Admin test alert").trim().slice(0, 80) || "Admin test alert";
    const bodyText = String(b.body ?? "Sent from the UnLost admin testing panel.").trim().slice(0, 200);
    const cleaned = target.trim().toLowerCase();
    const recipients = target === "team" ? getAdminEmails() : target === "me" ? [me] : INSTITUTE_EMAIL.test(cleaned) ? [cleaned] : [];
    if (!recipients.length) return fail("Choose a valid @iiitm.ac.in recipient.");
    for (const email of recipients) {
      await notify({ email, kind: "tag", title, body: bodyText });
    }
    await logAudit(me, "send-test-alert", `Sent "${title}" to ${recipients.join(", ")}`);
    return json({ ok: true, sentTo: recipients });
  }

  if (action === "broadcast-alert") {
    if (b.confirm !== true) return fail("Confirmation required before sending a campus broadcast.", 400);
    if (!(await checkRateLimit(`broadcast:${me}`, 5, 3_600_000))) {
      return fail("Broadcast limit reached (5 per hour). Wait before sending another.", 429);
    }
    const audience = b.audience === "all-users" ? "all-users" : "open-reports";
    const title = String(b.title ?? "").trim().slice(0, 80);
    const bodyText = String(b.body ?? "").trim().slice(0, 200);
    if (!title || !bodyText) return fail("Enter both a broadcast title and message.");

    const rawRows = audience === "all-users"
      ? await db.select({ email: users.email }).from(users).limit(500)
      : await db
          .select({ email: reports.email })
          .from(reports)
          .where(inArray(reports.status, ["Open", "At desk"]))
          .limit(500);
    const recipients = [...new Set(rawRows.map((x) => x.email.trim().toLowerCase()).filter((e) => INSTITUTE_EMAIL.test(e)))];
    if (!recipients.length) {
      return fail(audience === "all-users" ? "No signed-in campus users found." : "No users with open reports right now.", 404);
    }
    const now = Date.now();
    // Chunk multi-row inserts so large broadcasts stay well under D1 parameter limits.
    const chunkSize = 50;
    for (let i = 0; i < recipients.length; i += chunkSize) {
      const slice = recipients.slice(i, i + chunkSize);
      await db.insert(notifications).values(
        slice.map((email) => ({
          id: crypto.randomUUID(),
          email,
          kind: "tag" as const,
          title,
          body: bodyText,
          reportId: "",
          forReport: "",
          read: 0,
          created: now,
        }))
      );
    }
    if (canPush()) {
      waitUntil(
        sendPushBatch(recipients.map((email) => ({ email, title, body: bodyText, url: "/desk" }))).catch(() => null)
      );
    }
    await logAudit(me, "broadcast-alert", `Broadcast "${title}" to ${recipients.length} users (${audience})`);
    return json({ ok: true, count: recipients.length, audience });
  }

  if (action === "seed-test-data") {
    try {
      const { added, counts: testCounts } = await seedSandboxSamples();
      await logAudit(me, "seed-test-data", `Seeded ${added} sample items in Test Mode sandbox only`);
      return json({ ok: true, target: "sandbox", added, counts: await loadCounts(), testCounts });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Test storage unavailable.", 503);
    }
  }

  if (action === "run-lifecycle") {
    const result = await runLifecycle();
    await logAudit(me, "run-lifecycle", `Lifecycle check: ${result.reminded} reminded, ${result.archived} archived`);
    return json({ ok: true, ...result, counts: await loadCounts() });
  }

  if (action === "reset-test-data") {
    if (b.confirm !== true) return fail("Confirmation required to reset test mode data.", 400);
    try {
      const { counts: testCounts } = await resetSandboxData();
      await logAudit(me, "reset-test-data", "Reset all data in Test Mode sandbox");
      return json({ ok: true, target: "sandbox", counts: await loadCounts(), testCounts });
    } catch (e) {
      return fail(e instanceof Error ? e.message : "Test storage unavailable.", 503);
    }
  }

  if (action === "clear-data") {
    if (b.confirm !== true) return fail("Confirmation required for destructive clear actions.", 400);
    const scope = String(b.scope ?? "");
    const resetCounter = Boolean(b.resetCounter);
    const resetSettings = Boolean(b.resetSettings);
    const VALID_SCOPES = new Set(["lost", "found", "seeded", "products", "qr", "notifications", "stamps", "rate-limits", "sessions-other", "factory"]);
    if (!VALID_SCOPES.has(scope)) return fail("Unknown clear scope.");
    await logAudit(me, "clear-data", `Cleared scope: ${scope}${resetCounter ? " (counter reset)" : ""}${resetSettings ? " (settings reset)" : ""}`);

    if (scope === "lost") {
      const rows = await db.select({ id: reports.id }).from(reports).where(eq(reports.kind, "Lost"));
      const removed = await deleteReportsWithDeps(rows.map((x) => x.id));
      return json({ ok: true, scope, removed, counts: await loadCounts() });
    }

    if (scope === "found") {
      const rows = await db.select({ id: reports.id }).from(reports).where(eq(reports.kind, "Found"));
      const removed = await deleteReportsWithDeps(rows.map((x) => x.id));
      return json({ ok: true, scope, removed, counts: await loadCounts() });
    }

    if (scope === "seeded") {
      const rows = await db.select({ id: reports.id }).from(reports).where(eq(reports.owner, "admin-seed"));
      const removed = await deleteReportsWithDeps(rows.map((x) => x.id));
      return json({ ok: true, scope, removed, counts: await loadCounts() });
    }

    if (scope === "products") {
      const allRep = await db.select({ id: reports.id, photo: reports.photo }).from(reports);
      const allEv = await db.select({ evidence: claims.evidence }).from(claims);
      await db.batch([
        db.delete(claims),
        db.delete(events),
        db.delete(stamps),
        db.delete(notifications).where(inArray(notifications.kind, ["match", "claim", "pickup", "stamp"])),
        db.delete(reports),
        ...(resetCounter ? [db.update(caseCounter).set({ last: 0 }).where(eq(caseCounter.id, 1))] : []),
      ]);
      await Promise.allSettled([
        ...allRep.map((x) => deletePhoto(x.photo)),
        ...allEv.map((x) => deletePhoto(x.evidence)),
      ]);
      return json({ ok: true, scope, removed: allRep.length, counts: await loadCounts() });
    }

    if (scope === "qr") {
      await db.batch([
        db.delete(qrAlerts),
        db.delete(qrTags),
        db.delete(notifications).where(eq(notifications.kind, "tag")),
      ]);
      return json({ ok: true, scope, counts: await loadCounts() });
    }

    if (scope === "notifications") {
      await db.delete(notifications);
      return json({ ok: true, scope, counts: await loadCounts() });
    }

    if (scope === "stamps") {
      await db.delete(stamps);
      return json({ ok: true, scope, counts: await loadCounts() });
    }

    if (scope === "rate-limits") {
      await db.delete(rateLimits);
      return json({ ok: true, scope, counts: await loadCounts() });
    }

    if (scope === "sessions-other") {
      const token = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`).exec(r.headers.get("cookie") ?? "")?.[1];
      const keep = token ? await sha256(token) : "";
      if (keep) {
        await db.run(sql`DELETE FROM sessions WHERE token_hash <> ${keep}`);
      } else {
        await db.delete(sessions);
      }
      return json({ ok: true, scope, counts: await loadCounts() });
    }

    if (scope === "factory") {
      const allRep = await db.select({ photo: reports.photo }).from(reports);
      const allEv = await db.select({ evidence: claims.evidence }).from(claims);
      if (resetSettings) {
        await db.batch([
          db.delete(claims),
          db.delete(events),
          db.delete(stamps),
          db.delete(notifications),
          db.delete(qrAlerts),
          db.delete(qrTags),
          db.delete(rateLimits),
          db.delete(reports),
          db.update(caseCounter).set({ last: 0 }).where(eq(caseCounter.id, 1)),
          db.delete(appSettings).where(ne(appSettings.key, SCHEMA_VERSION_KEY)),
          db.delete(customCategories),
          db.delete(customZones),
        ]);
        invalidateConfigCache();
      } else {
        await db.batch([
          db.delete(claims),
          db.delete(events),
          db.delete(stamps),
          db.delete(notifications),
          db.delete(qrAlerts),
          db.delete(qrTags),
          db.delete(rateLimits),
          db.delete(reports),
          db.update(caseCounter).set({ last: 0 }).where(eq(caseCounter.id, 1)),
        ]);
      }
      await Promise.allSettled([
        ...allRep.map((x) => deletePhoto(x.photo)),
        ...allEv.map((x) => deletePhoto(x.evidence)),
      ]);
      return json({ ok: true, scope, counts: await loadCounts(), config: await getAppConfig() });
    }

    return fail("Unknown clear scope.");
  }

  return fail("Unknown admin action.");
}

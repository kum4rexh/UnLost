import { testContext } from "./test-context";
import { env, waitUntil } from "cloudflare:workers";
import { and, desc, eq, gt, ne, or, sql } from "drizzle-orm";
import { getDb } from "../db";
import { events, notifications, reports, sessions } from "../db/schema";
import { decodeVec, scoreMatch, whenOf, type MatchOptions } from "./clip-match";
import { getAppConfig } from "./config";
import { resolveZoneLabel } from "./config-shared";
import type { CampusItem } from "./campus";
import { firebaseReady } from "./firebase-config";
import { canPush, sendPushBatch } from "./push";

// Never transfer photo data through D1 for lists, matching or the desk.
export const cardFields = {
  id: reports.id, caseCode: reports.caseCode, title: reports.title, category: reports.category,
  place: reports.place, zone: reports.zone, zones: reports.zones, kind: reports.kind,
  date: reports.date, timeApprox: reports.timeApprox, details: reports.details,
  route: reports.route, created: reports.created, status: reports.status, email: reports.email,
  hasPhoto: sql<number>`${reports.photo} <> ''`.as("has_photo"),
};

// Older databases may already contain the six training cases.
export const visibleReport = () => demoSignIn() ? undefined : ne(reports.owner, "seed-kinetix");

type Report = typeof reports.$inferSelect;
type Card = Pick<Report, Exclude<keyof typeof cardFields, "hasPhoto">> & { hasPhoto: number };
type Candidate = Pick<Report, "id" | "caseCode" | "title" | "category" | "place" | "zone" |
  "zones" | "kind" | "date" | "timeApprox" | "details" | "email" | "imageVec" | "textVec">;

export function getAdminEmails(): string[] {
  return (env.ADMIN_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter((e) => e.includes("@"));
}
export const isAdmin = (email: string) => Boolean(email) && getAdminEmails().includes(email.trim().toLowerCase());
export const COOKIE = "campusfix_session";

export const fail = (error: string, status = 400) =>
  Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });
export const json = (data: unknown) => Response.json(data, { headers: { "Cache-Control": "no-store" } });

/** Safely reads a JSON object request body, returning null for malformed or non-object payloads. */
export async function readJson<T extends Record<string, unknown> = Record<string, unknown>>(r: Request): Promise<T | null> {
  try {
    const parsed: unknown = await r.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

/** Test accounts exist only on the local dev server, and only until Firebase is set up. */
export const demoSignIn = () => import.meta.env.DEV && import.meta.env.VITE_CAMPUSFIX_TEST === "1" && !firebaseReady;
export const canMail = () => Boolean(env.RESEND_API_KEY && env.MAIL_FROM);

export async function sha256(text: string) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text)));
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Unbiased random string from an alphabet. */
export function randomFrom(alphabet: string, length: number) {
  const limit = 256 - (256 % alphabet.length);
  let out = "";
  while (out.length < length) {
    for (const b of crypto.getRandomValues(new Uint8Array(length))) {
      if (b < limit && out.length < length) out += alphabet[b % alphabet.length];
    }
  }
  return out;
}

export function pickupCode() {
  const L = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  return `${randomFrom(L, 1)}${randomFrom("23456789", 1)}${randomFrom(L, 1)}-${randomFrom("0123456789", 3)}`;
}

/** Verified institute email behind this request, or "" when signed out. */
export async function viewer(r: Request): Promise<string> {
  const test = testContext.getStore();
  if (test) return test.email;
  const token = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-f0-9]{64})`).exec(r.headers.get("cookie") ?? "")?.[1];
  if (!token) return "";
  const row = await getDb()
    .select()
    .from(sessions)
    .where(and(eq(sessions.tokenHash, await sha256(token)), gt(sessions.expires, Date.now())))
    .get();
  return row && (row.via === "google" || demoSignIn()) ? row.email : "";
}

export async function sendMail(to: string, subject: string, text: string): Promise<boolean> {
  if (!canMail()) return false;
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from: env.MAIL_FROM, to, subject, text }),
  }).catch(() => null);
  return Boolean(res?.ok);
}

/** Fire-and-forget mail + Web Push helper so user requests never wait on external push/email latency. */
function queueAlerts(jobs: { email: string; title: string; body: string; reportId?: string }[]) {
  if (testContext.getStore()) return;
  if ((!canMail() && !canPush()) || !jobs.length) return;
  const tasks: Promise<unknown>[] = [];
  if (canMail()) {
    tasks.push(
      Promise.allSettled(
        jobs.map((j) => sendMail(j.email, `UnLost: ${j.title}`, `${j.body}\n\nOpen UnLost to see it.`))
      )
    );
  }
  if (canPush()) {
    tasks.push(
      sendPushBatch(
        jobs.map((j) => ({ email: j.email, title: j.title, body: j.body, url: j.reportId ? "/desk" : "/desk" }))
      )
    );
  }
  waitUntil(Promise.allSettled(tasks));
}

export async function notify(n: {
  email: string;
  kind: "match" | "claim" | "pickup" | "tag" | "stamp" | "reminder" | "archive";
  title: string;
  body: string;
  reportId?: string;
  forReport?: string;
}) {
  await getDb().insert(notifications).values({
    id: crypto.randomUUID(),
    email: n.email,
    kind: n.kind,
    title: n.title,
    body: n.body,
    reportId: n.reportId ?? "",
    forReport: n.forReport ?? "",
    read: 0,
    created: Date.now(),
  });
  queueAlerts([{ email: n.email, title: n.title, body: n.body, reportId: n.reportId }]);
}

export async function logEvent(reportId: string, note: string) {
  await getDb().insert(events).values({ id: crypto.randomUUID(), reportId, note, created: Date.now() });
}

/** The only shape of a report that leaves the server publicly. */
export function publicItem(r: Card, me: string, match?: { reasons: string[]; byPhoto: boolean }): CampusItem {
  return {
    id: r.id,
    caseCode: r.caseCode,
    title: r.title,
    category: r.category,
    place: r.place,
    zone: r.zone,
    zones: r.zones.split(",").filter(Boolean),
    kind: r.kind === "Lost" ? "Lost" : "Found",
    date: r.date,
    timeApprox: r.timeApprox,
    details: r.details,
    route: r.route,
    photo: r.hasPhoto ? (testContext.getStore()
      ? `/api/admin/sandbox?actor=${testContext.getStore()?.id}&resource=items&photo=${r.id}`
      : `/api/items?photo=${r.id}`) : "",
    status: r.status,
    mine: me !== "" && r.email === me,
    reasons: match?.reasons ?? [],
    byPhoto: match?.byPhoto ?? false,
  };
}

/** Builds MatchOptions from the live admin-configurable AppConfig. */
export function matchOptionsFromConfig(cfg: Awaited<ReturnType<typeof getAppConfig>>): MatchOptions {
  const extraCategoryWords: Record<string, string[]> = {};
  for (const c of cfg.categories) {
    if (!c.builtin && c.keywords.length) extraCategoryWords[c.id] = c.keywords;
  }
  const extraZones = cfg.zones.filter((z) => !z.builtin && z.enabled).map((z) => ({ id: z.id, label: z.label, words: z.words }));
  return {
    photoThreshold: cfg.settings.matchPhotoThreshold,
    strongThreshold: cfg.settings.matchStrongThreshold,
    lookThreshold: cfg.settings.matchLookThreshold,
    extraCategoryWords,
    extraZones,
  };
}

/** Compares one open lost report with one open found report. */
function pair(lost: Candidate, found: Candidate, opts?: MatchOptions) {
  return scoreMatch(
    {
      text: `${lost.title} ${lost.details}`,
      textVec: decodeVec(lost.textVec),
      photoVec: decodeVec(lost.imageVec),
      zones: lost.zones.split(","),
      category: lost.category,
      lostAt: whenOf(lost.date, lost.timeApprox),
    },
    found,
    opts
  );
}

/** Runs when a report is published: SQL-prefilters recent open candidates, batch-inserts alerts, and queues emails asynchronously. */
export async function matchNewReport(fresh: Report): Promise<number> {
  const cfg = await getAppConfig();
  const opts = matchOptionsFromConfig(cfg);
  const targetKind = fresh.kind === "Lost" ? "Found" : "Lost";
  // Pre-filter in SQL using reports_match index (same category or 'other' catch-all), bounded to latest 250 open cases
  const catFilter = fresh.category === "other"
    ? undefined
    : or(eq(reports.category, fresh.category), eq(reports.category, "other"));
  const others = await getDb()
    .select({
      id: reports.id, caseCode: reports.caseCode, title: reports.title, category: reports.category,
      place: reports.place, zone: reports.zone, zones: reports.zones, kind: reports.kind,
      date: reports.date, timeApprox: reports.timeApprox, details: reports.details,
      email: reports.email, imageVec: reports.imageVec, textVec: reports.textVec,
    })
    .from(reports)
    .where(and(
      visibleReport(),
      eq(reports.kind, targetKind),
      ne(reports.status, "Returned"),
      ne(reports.email, fresh.email),
      ...(catFilter ? [catFilter] : []),
    ))
    .orderBy(desc(reports.created))
    .limit(250);
  const hits = others
    .map((o) => {
      const [lost, found] = fresh.kind === "Lost" ? [fresh, o] : [o, fresh];
      return { lost, found, m: pair(lost, found, opts) };
    })
    .filter((h) => h.m.strong)
    .sort((a, b) => b.m.score - a.m.score)
    .slice(0, fresh.kind === "Lost" ? 3 : 50);

  if (!hits.length) return 0;
  const now = Date.now();
  const rows = hits.map(({ lost, found, m }) => ({
    id: crypto.randomUUID(),
    email: lost.email,
    kind: "match" as const,
    title: `Possible match for ${lost.title}`,
    body: `${found.caseCode}, ${resolveZoneLabel(found.zone, cfg.zones)}. ${m.reasons.join(". ")}.`,
    reportId: found.id,
    forReport: lost.id,
    read: 0,
    created: now,
  }));
  // Single multi-row insert instead of N sequential D1 round-trips
  await getDb().insert(notifications).values(rows);
  queueAlerts(rows.map((r) => ({ email: r.email, title: r.title, body: r.body, reportId: r.reportId })));
  return hits.length;
}

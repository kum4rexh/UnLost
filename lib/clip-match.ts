import type { reports } from "../db/schema";
import { ZONES, zoneLabel } from "./campus";

type Report = Pick<typeof reports.$inferSelect, "title" | "details" | "place" | "category" |
  "zones" | "date" | "timeApprox" | "imageVec">;

/** Everyday words that name the same object. Used beside CLIP, and alone while it loads. */
export const SAME_THING: Record<string, string[]> = {
  calculator: ["calculator", "calc", "scientific", "graphing", "casio", "maths", "math"],
  earbuds: ["earbuds", "earbud", "airpods", "earphones", "headphones", "pods", "buds", "tws"],
  keys: ["key", "keys", "keychain", "keyring"],
  charger: ["charger", "adapter", "brick", "usb", "cable", "65w"],
  id: ["id", "badge", "lanyard", "identity"],
  bottle: ["bottle", "flask", "sipper"],
};

const FILLER = new Set(
  "a an the my i it is was in on at of to and or after before near from with have had left lost found this that morning evening today yesterday some something".split(" ")
);

export function tokenize(text: string): string[] {
  const words = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/);
  return [...new Set(words.filter((w) => w.length > 1 && !FILLER.has(w)))];
}

export interface MatchOptions {
  photoThreshold?: number;
  strongThreshold?: number;
  lookThreshold?: number;
  extraCategoryWords?: Record<string, string[]>;
  extraZones?: { id: string; label: string; words: string[] }[];
}

const conceptOf = (word: string, extra?: Record<string, string[]>) => {
  const builtin = Object.keys(SAME_THING).find((c) => SAME_THING[c].includes(word));
  if (builtin) return builtin;
  if (!extra) return undefined;
  return Object.keys(extra).find((c) => extra[c].includes(word));
};

/** What the finder actually typed. This is also the keyword-board baseline the pilot compares against. */
const written = (r: Pick<Report, "title" | "details" | "place">) => tokenize(`${r.title} ${r.details} ${r.place}`);

export function keywordScore(query: string, r: Pick<Report, "title" | "details" | "place">): number {
  const words = new Set(written(r));
  return tokenize(query).filter((t) => words.has(t)).length;
}

export function decodeVec(b64: string): Float32Array | null {
  if (!b64) return null;
  try {
    const raw = Int8Array.from(atob(b64), (c) => c.charCodeAt(0));
    if (raw.length !== 512) return null;
    let norm = 0;
    for (const x of raw) norm += x * x;
    if (!norm) return null;
    return Float32Array.from(raw, (x) => x / Math.sqrt(norm));
  } catch {
    return null;
  }
}

export function cosine(a: Float32Array | null, b: Float32Array | null): number | null {
  if (!a || !b) return null;
  let s = 0;
  for (let i = 0; i < a.length; i++) s += a[i] * b[i];
  return s;
}

/** "11:10 AM" on 2026-12-30 (campus time) as epoch ms, or null when the time was typed loosely. */
export function whenOf(date: string, time: string): number | null {
  const m = /^(\d{1,2}):(\d\d)\s*([AP]M)?$/i.exec(time.trim());
  if (!m) return null;
  let h = Number(m[1]);
  if (m[3]) h = (h % 12) + (m[3].toUpperCase() === "PM" ? 12 : 0);
  const t = Date.parse(`${date}T${String(h).padStart(2, "0")}:${m[2]}:00+05:30`);
  return Number.isNaN(t) ? null : t;
}

export interface Description {
  text: string;
  /** CLIP embedding of the words, compared with report photos */
  textVec?: Float32Array | null;
  /** CLIP embedding of a photo the person already had, compared with report photos */
  photoVec?: Float32Array | null;
  zones?: string[];
  category?: string;
  lostAt?: number | null;
}

export interface Match {
  score: number;
  reasons: string[];
  byPhoto: boolean;
  /** Good enough to interrupt somebody with an alert */
  strong: boolean;
}

const HOUR = 3_600_000;

/** Photo and words decide whether something is a candidate; place and time order the candidates. */
export function scoreMatch(want: Description, r: Report, opts?: MatchOptions): Match {
  const none: Match = { score: 0, reasons: [], byPhoto: false, strong: false };
  const reasons: string[] = [];
  const image = want.textVec || want.photoVec ? decodeVec(r.imageVec) : null;
  const photoMin = opts?.photoThreshold ?? 0.155;
  const strongMin = opts?.strongThreshold ?? 0.2;
  const lookMin = opts?.lookThreshold ?? 0.7;

  // Thresholds were read off MobileCLIP-S0 scores: right item 0.16-0.30, wrong item up to about 0.15.
  const bySight = cosine(want.textVec ?? null, image);
  let photo = bySight !== null && bySight >= photoMin ? Math.min(1, (bySight - (photoMin - 0.025)) / 0.14) * 6 : 0;
  if (photo) reasons.push("The photo looks like your description");
  const byLook = cosine(want.photoVec ?? null, image);
  if (byLook !== null && byLook >= lookMin) {
    photo = Math.max(photo, ((byLook - Math.max(0.1, lookMin - 0.1)) / Math.max(0.1, 1 - (lookMin - 0.1))) * 7);
    reasons.push("Looks like your photo");
  }

  const have = new Set(written(r));
  const tokens = tokenize(want.text);
  const shared = tokens.filter((t) => have.has(t));
  const sameKind = tokens.some((t) => conceptOf(t, opts?.extraCategoryWords) === r.category) || (want.category !== "other" && want.category === r.category);
  let words = shared.length * 1.2;
  if (sameKind) words += 2;
  if (shared.length) reasons.push(`Both mention ${shared.slice(0, 3).join(", ")}`);
  else if (sameKind && !photo) reasons.push("Same kind of item");

  if (!photo && !words) return none;

  const allZones = [
    ...ZONES.map((z) => ({ id: z.id as string, label: z.label as string, words: z.words as readonly string[] })),
    ...(opts?.extraZones ?? []),
  ];
  const named = allZones.filter((z) => tokens.some((t) => z.words.includes(t))).map((z) => z.id);
  const places = new Set([...(want.zones ?? []), ...named]);
  let score = photo + words;
  const here = r.zones.split(",").find((z) => places.has(z));
  if (here) {
    score += 1.5;
    const lbl = allZones.find((z) => z.id === here)?.label ?? zoneLabel(here);
    reasons.push(`${lbl} is on your route`);
  }

  const foundAt = whenOf(r.date, r.timeApprox);
  if (want.lostAt && foundAt) {
    const gap = foundAt - want.lostAt;
    if (gap < -3 * HOUR) return none; // found before it was lost
    if (gap < 72 * HOUR) {
      score += 1;
      const h = Math.max(0, Math.round(gap / HOUR));
      reasons.push(h < 1 ? "Found around the same time" : `Found about ${h} hour${h === 1 ? "" : "s"} later`);
    }
  }

  // “Something else” has no category signal. Use actual item words, not place names.
  const title = tokenize(r.title);
  const titleMatch = title.length > 0 && title.every((word) => tokens.includes(word));
  const otherMatch = want.category === "other" && r.category === "other" && Boolean(here) &&
    (titleMatch || tokenize(`${r.title} ${r.details}`).filter((word) => tokens.includes(word)).length >= 2 ||
      (byLook ?? 0) >= Math.min(0.95, lookMin + 0.1));
  const strong = otherMatch || (bySight ?? 0) >= strongMin || (sameKind && (Boolean(here) || photo > 0 || shared.length > 1));
  return { score, reasons, byPhoto: photo > 0, strong };
}

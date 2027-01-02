import { asc, eq, ne } from "drizzle-orm";
import { getDb } from "../db";
import { appSettings, customCategories, customZones } from "../db/schema";
import { CATEGORIES, MAIN_ZONES, ZONES } from "./campus";
import {
  DEFAULT_SETTINGS,
  PLACE_GROUPS,
  SITE_THEMES,
  safeBannerUrl,
  safeHexColor,
  splitKeywords,
  type AppSettings,
  type BannerPlacement,
  type BannerTone,
  type CategoryDef,
  type CustomMapObject,
  type CustomObjectKind,
  type CustomPlace,
  type PlaceOverride,
  type PlaceTransform,
  type PublicAppConfig,
  type SiteThemeId,
  type ZoneDef,
} from "./config-shared";

const OBJECT_KINDS: CustomObjectKind[] = ["building", "dome", "kiosk", "tree", "lamp", "bench", "pin"];
import { ensureDb, SCHEMA_VERSION_KEY } from "./ensure-db";
import { testContext } from "./test-context";

const CONFIG_CACHE_TTL_MS = 10_000;
const configCache = new Map<string, { value: PublicAppConfig; expires: number }>();

const cacheKey = () => (testContext.getStore() ? "test" : "live");

export function invalidateConfigCache() {
  configCache.delete(cacheKey());
}

const clamp = (n: unknown, min: number, max: number, fallback: number) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : fallback;
};

const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

function strArray(v: unknown, fallback: string[], maxItems = 40, maxLen = 100): string[] {
  if (!Array.isArray(v)) return fallback;
  const out = v
    .map((x) => String(x ?? "").trim().slice(0, maxLen))
    .filter(Boolean)
    .slice(0, maxItems);
  return out;
}

function parseJson<T>(raw: string | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function sanitizeSettingsPatch(patch: Partial<Record<keyof AppSettings, unknown>>, base: AppSettings): Partial<AppSettings> {
  const out: Partial<AppSettings> = {};
  if ("siteName" in patch) out.siteName = String(patch.siteName ?? "").trim().slice(0, 32) || DEFAULT_SETTINGS.siteName;
  if ("campusLabel" in patch) out.campusLabel = String(patch.campusLabel ?? "").trim().slice(0, 60) || DEFAULT_SETTINGS.campusLabel;
  if ("theme" in patch) {
    const candidate = String(patch.theme ?? "").trim().toLowerCase() as SiteThemeId;
    out.theme = SITE_THEMES.some((t) => t.id === candidate) ? candidate : DEFAULT_SETTINGS.theme;
  }
  if ("accentOverride" in patch) {
    const raw = String(patch.accentOverride ?? "").trim();
    out.accentOverride = raw ? safeHexColor(raw, "") : "";
  }
  if ("heroLines" in patch && Array.isArray(patch.heroLines)) {
    const lines = [0, 1, 2, 3].map((i) => String((patch.heroLines as unknown[])[i] ?? "").trim().slice(0, 26) || DEFAULT_SETTINGS.heroLines[i]) as [string, string, string, string];
    out.heroLines = lines;
  }
  if ("heroSubtext" in patch) out.heroSubtext = String(patch.heroSubtext ?? "").trim().slice(0, 320) || DEFAULT_SETTINGS.heroSubtext;
  if ("heroSearchPlaceholder" in patch) out.heroSearchPlaceholder = String(patch.heroSearchPlaceholder ?? "").trim().slice(0, 60) || DEFAULT_SETTINGS.heroSearchPlaceholder;
  if ("boardSearchPlaceholder" in patch) out.boardSearchPlaceholder = String(patch.boardSearchPlaceholder ?? "").trim().slice(0, 60) || DEFAULT_SETTINGS.boardSearchPlaceholder;
  if ("lostButtonLabel" in patch) out.lostButtonLabel = String(patch.lostButtonLabel ?? "").trim().slice(0, 40) || DEFAULT_SETTINGS.lostButtonLabel;
  if ("foundButtonLabel" in patch) out.foundButtonLabel = String(patch.foundButtonLabel ?? "").trim().slice(0, 40) || DEFAULT_SETTINGS.foundButtonLabel;
  if ("casesTitle" in patch) out.casesTitle = String(patch.casesTitle ?? "").trim().slice(0, 60) || DEFAULT_SETTINGS.casesTitle;
  if ("emptyCasesTitle" in patch) out.emptyCasesTitle = String(patch.emptyCasesTitle ?? "").trim().slice(0, 60) || DEFAULT_SETTINGS.emptyCasesTitle;
  if ("emptyCasesText" in patch) out.emptyCasesText = String(patch.emptyCasesText ?? "").trim().slice(0, 260) || DEFAULT_SETTINGS.emptyCasesText;
  if ("storyTitle" in patch) out.storyTitle = String(patch.storyTitle ?? "").trim().slice(0, 80) || DEFAULT_SETTINGS.storyTitle;
  if ("tagsTitle" in patch) out.tagsTitle = String(patch.tagsTitle ?? "").trim().slice(0, 80) || DEFAULT_SETTINGS.tagsTitle;
  if ("tagsSubtext" in patch) out.tagsSubtext = String(patch.tagsSubtext ?? "").trim().slice(0, 320) || DEFAULT_SETTINGS.tagsSubtext;
  if ("tagsCtaLabel" in patch) out.tagsCtaLabel = String(patch.tagsCtaLabel ?? "").trim().slice(0, 40) || DEFAULT_SETTINGS.tagsCtaLabel;
  if ("featuresTitle" in patch) out.featuresTitle = String(patch.featuresTitle ?? "").trim().slice(0, 80) || DEFAULT_SETTINGS.featuresTitle;
  if ("footerHeadline" in patch) out.footerHeadline = String(patch.footerHeadline ?? "").trim().slice(0, 80) || DEFAULT_SETTINGS.footerHeadline;
  if ("footerCredit" in patch) out.footerCredit = String(patch.footerCredit ?? "").trim().slice(0, 120) || DEFAULT_SETTINGS.footerCredit;
  if ("lastPublishedAt" in patch) out.lastPublishedAt = Math.max(0, Math.round(Number(patch.lastPublishedAt) || 0));
  if ("bannerEnabled" in patch) out.bannerEnabled = bool(patch.bannerEnabled, base.bannerEnabled);
  if ("bannerText" in patch) out.bannerText = String(patch.bannerText ?? "").trim().slice(0, 180);
  if ("bannerTone" in patch) {
    const tone = String(patch.bannerTone ?? "").trim().toLowerCase() as BannerTone;
    out.bannerTone = (["accent", "amber", "mint", "neutral"] as BannerTone[]).includes(tone) ? tone : DEFAULT_SETTINGS.bannerTone;
  }
  if ("bannerPlacement" in patch) {
    const pl = String(patch.bannerPlacement ?? "").trim().toLowerCase() as BannerPlacement;
    out.bannerPlacement = (["hero", "top"] as BannerPlacement[]).includes(pl) ? pl : DEFAULT_SETTINGS.bannerPlacement;
  }
  if ("bannerLinkLabel" in patch) out.bannerLinkLabel = String(patch.bannerLinkLabel ?? "").trim().slice(0, 40);
  if ("bannerLinkUrl" in patch) out.bannerLinkUrl = safeBannerUrl(patch.bannerLinkUrl);
  if ("showMarquee" in patch) out.showMarquee = bool(patch.showMarquee, base.showMarquee);
  if ("showRetrace" in patch) out.showRetrace = bool(patch.showRetrace, base.showRetrace);
  if ("showTorch" in patch) out.showTorch = bool(patch.showTorch, base.showTorch);
  if ("showStory" in patch) out.showStory = bool(patch.showStory, base.showStory);
  if ("showTagsSection" in patch) out.showTagsSection = bool(patch.showTagsSection, base.showTagsSection);
  if ("showFeaturesSection" in patch) out.showFeaturesSection = bool(patch.showFeaturesSection, base.showFeaturesSection);
  if ("featuresOpenDefault" in patch) out.featuresOpenDefault = bool(patch.featuresOpenDefault, base.featuresOpenDefault);
  if ("showHeroKbd" in patch) out.showHeroKbd = bool(patch.showHeroKbd, base.showHeroKbd);
  if ("maintenanceMode" in patch) out.maintenanceMode = bool(patch.maintenanceMode, base.maintenanceMode);
  if ("maintenanceMessage" in patch) out.maintenanceMessage = String(patch.maintenanceMessage ?? "").trim().slice(0, 240) || DEFAULT_SETTINGS.maintenanceMessage;
  if ("allowNewReports" in patch) out.allowNewReports = bool(patch.allowNewReports, base.allowNewReports);
  if ("allowClaims" in patch) out.allowClaims = bool(patch.allowClaims, base.allowClaims);
  if ("allowQrTags" in patch) out.allowQrTags = bool(patch.allowQrTags, base.allowQrTags);
  if ("maxClaimAttempts" in patch) out.maxClaimAttempts = Math.round(clamp(patch.maxClaimAttempts, 1, 10, base.maxClaimAttempts));
  if ("rateLimitReportsPerHour" in patch) out.rateLimitReportsPerHour = Math.round(clamp(patch.rateLimitReportsPerHour, 1, 200, base.rateLimitReportsPerHour));
  if ("rateLimitSearchesPerMin" in patch) out.rateLimitSearchesPerMin = Math.round(clamp(patch.rateLimitSearchesPerMin, 5, 500, base.rateLimitSearchesPerMin));
  if ("rateLimitQrPerHour" in patch) out.rateLimitQrPerHour = Math.round(clamp(patch.rateLimitQrPerHour, 1, 200, base.rateLimitQrPerHour));
  if ("matchPhotoThreshold" in patch) out.matchPhotoThreshold = Number(clamp(patch.matchPhotoThreshold, 0.05, 0.5, base.matchPhotoThreshold).toFixed(3));
  if ("matchStrongThreshold" in patch) out.matchStrongThreshold = Number(clamp(patch.matchStrongThreshold, 0.08, 0.6, base.matchStrongThreshold).toFixed(3));
  if ("matchLookThreshold" in patch) out.matchLookThreshold = Number(clamp(patch.matchLookThreshold, 0.3, 0.98, base.matchLookThreshold).toFixed(3));
  if ("qrPresets" in patch) {
    const cleaned = strArray(patch.qrPresets, base.qrPresets, 12, 80);
    if (cleaned.length) out.qrPresets = cleaned;
  }
  if ("ledItems" in patch && Array.isArray(patch.ledItems)) {
    const pairs = (patch.ledItems as unknown[])
      .map((p) => (Array.isArray(p) ? [String(p[0] ?? "").trim().slice(0, 32), String(p[1] ?? "").trim().slice(0, 40)] as [string, string] : null))
      .filter((p): p is [string, string] => Boolean(p && (p[0] || p[1])))
      .slice(0, 16);
    if (pairs.length) out.ledItems = pairs;
  }
  if ("hiddenCategories" in patch) out.hiddenCategories = strArray(patch.hiddenCategories, base.hiddenCategories, 40, 40);
  if ("hiddenZones" in patch) out.hiddenZones = strArray(patch.hiddenZones, base.hiddenZones, 60, 40);
  if ("mapDefaultNight" in patch) out.mapDefaultNight = bool(patch.mapDefaultNight, base.mapDefaultNight);
  if ("mapDefaultFlat" in patch) out.mapDefaultFlat = bool(patch.mapDefaultFlat, base.mapDefaultFlat);
  if ("mapShowLabels" in patch) out.mapShowLabels = bool(patch.mapShowLabels, base.mapShowLabels);
  if ("mapShowAreas" in patch) out.mapShowAreas = bool(patch.mapShowAreas, base.mapShowAreas);
  if ("mapSunIntensity" in patch) out.mapSunIntensity = Number(clamp(patch.mapSunIntensity, 0.5, 8, base.mapSunIntensity).toFixed(2));
  if ("mapMarkerColor" in patch) out.mapMarkerColor = safeHexColor(patch.mapMarkerColor, base.mapMarkerColor);
  if ("mapHiddenPlaces" in patch) out.mapHiddenPlaces = strArray(patch.mapHiddenPlaces, base.mapHiddenPlaces, 100, 48);
  if ("mapPlaceOverrides" in patch && patch.mapPlaceOverrides && typeof patch.mapPlaceOverrides === "object") {
    const cleaned: Record<string, PlaceOverride> = {};
    for (const [id, raw] of Object.entries(patch.mapPlaceOverrides as Record<string, unknown>)) {
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Record<string, unknown>;
      const entry: PlaceOverride = {};
      if (typeof r.label === "string" && r.label.trim()) entry.label = r.label.trim().slice(0, 60);
      if (typeof r.note === "string" && r.note.trim()) entry.note = r.note.trim().slice(0, 260);
      if (typeof r.group === "string" && PLACE_GROUPS.includes(r.group as CustomPlace["group"])) entry.group = r.group as CustomPlace["group"];
      if (typeof r.zone === "string" && r.zone.trim()) entry.zone = r.zone.trim().slice(0, 40);
      if (Object.keys(entry).length) cleaned[id.slice(0, 48)] = entry;
    }
    out.mapPlaceOverrides = cleaned;
  }
  if ("mapPlaceTransforms" in patch && patch.mapPlaceTransforms && typeof patch.mapPlaceTransforms === "object") {
    const cleaned: Record<string, PlaceTransform> = {};
    for (const [id, raw] of Object.entries(patch.mapPlaceTransforms as Record<string, unknown>)) {
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Record<string, unknown>;
      const t: PlaceTransform = {};
      if (r.dx !== undefined) t.dx = Number(clamp(r.dx, -400, 400, 0).toFixed(1));
      if (r.dy !== undefined) t.dy = Number(clamp(r.dy, -40, 120, 0).toFixed(1));
      if (r.dz !== undefined) t.dz = Number(clamp(r.dz, -400, 400, 0).toFixed(1));
      if (r.scale !== undefined) t.scale = Number(clamp(r.scale, 0.25, 4, 1).toFixed(2));
      if (r.rotY !== undefined) t.rotY = Number(clamp(r.rotY, -180, 180, 0).toFixed(1));
      cleaned[id.slice(0, 48)] = t;
    }
    out.mapPlaceTransforms = cleaned;
  }
  if ("mapCustomObjects" in patch && Array.isArray(patch.mapCustomObjects)) {
    const cleaned: CustomMapObject[] = [];
    for (const raw of (patch.mapCustomObjects as unknown[]).slice(0, 80)) {
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Record<string, unknown>;
      const id = String(r.id ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 48);
      if (!id) continue;
      const kind = OBJECT_KINDS.includes(r.kind as CustomObjectKind) ? (r.kind as CustomObjectKind) : "building";
      cleaned.push({
        id,
        kind,
        label: String(r.label ?? "").trim().slice(0, 60) || "New object",
        note: String(r.note ?? "").trim().slice(0, 260),
        zone: String(r.zone ?? "academic").trim().slice(0, 40) || "academic",
        group: PLACE_GROUPS.includes(r.group as CustomMapObject["group"]) ? (r.group as CustomMapObject["group"]) : "more",
        x: Number(clamp(r.x, -600, 1200, 180).toFixed(1)),
        y: Number(clamp(r.y, -20, 150, 0).toFixed(1)),
        z: Number(clamp(r.z, -600, 900, 60).toFixed(1)),
        w: Number(clamp(r.w, 1, 180, 22).toFixed(1)),
        h: Number(clamp(r.h, 1, 120, 16).toFixed(1)),
        d: Number(clamp(r.d, 1, 180, 18).toFixed(1)),
        rotY: Number(clamp(r.rotY, -180, 180, 0).toFixed(1)),
        scale: Number(clamp(r.scale, 0.25, 4, 1).toFixed(2)),
        color: safeHexColor(r.color, "#d8cbb8"),
      });
    }
    out.mapCustomObjects = cleaned;
  }
  if ("mapCustomPlaces" in patch && Array.isArray(patch.mapCustomPlaces)) {
    const cleaned: CustomPlace[] = [];
    for (const raw of (patch.mapCustomPlaces as unknown[]).slice(0, 60)) {
      if (!raw || typeof raw !== "object") continue;
      const r = raw as Record<string, unknown>;
      const id = String(r.id ?? "").trim().toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
      const label = String(r.label ?? "").trim().slice(0, 60);
      const zone = String(r.zone ?? "").trim().slice(0, 40);
      const x = Number(r.x);
      const y = Number(r.y);
      if (!id || !label || !zone || !Number.isFinite(x) || !Number.isFinite(y)) continue;
      cleaned.push({
        id,
        label,
        zone,
        group: PLACE_GROUPS.includes(r.group as CustomPlace["group"]) ? (r.group as CustomPlace["group"]) : "more",
        note: String(r.note ?? "").trim().slice(0, 260),
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
      });
    }
    out.mapCustomPlaces = cleaned;
  }
  return out;
}

/** Reads merged live settings, categories and zones from D1 with short isolate caching and safe fallback. */
export async function getAppConfig(): Promise<PublicAppConfig> {
  const key = cacheKey();
  const hit = configCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;

  await ensureDb();
  const db = getDb();
  try {
    const [settingRows, catRows, zoneRows] = await Promise.all([
      db.select().from(appSettings),
      db.select().from(customCategories).orderBy(asc(customCategories.sortOrder), asc(customCategories.created)),
      db.select().from(customZones).orderBy(asc(customZones.created)),
    ]);

    const kv = new Map(settingRows.map((r) => [r.key, r.value]));
    const settings: AppSettings = { ...DEFAULT_SETTINGS };
    for (const k of Object.keys(DEFAULT_SETTINGS) as (keyof AppSettings)[]) {
      if (!kv.has(k)) continue;
      const parsed = parseJson<unknown>(kv.get(k), DEFAULT_SETTINGS[k]);
      Object.assign(settings, sanitizeSettingsPatch({ [k]: parsed }, settings));
    }

    const hiddenCats = new Set(settings.hiddenCategories);
    const hiddenZones = new Set(settings.hiddenZones);

    const categories: CategoryDef[] = [
      ...CATEGORIES.map((c) => ({
        id: c.id,
        label: c.label,
        keywords: [],
        builtin: true,
        enabled: !hiddenCats.has(c.id),
      })),
      ...catRows
        .filter((c) => !CATEGORIES.some((b) => b.id === c.id))
        .map((c) => ({
          id: c.id,
          label: c.label,
          keywords: splitKeywords(c.keywords),
          builtin: false,
          enabled: c.enabled === 1 && !hiddenCats.has(c.id),
        })),
    ];

    const zones: ZoneDef[] = [
      ...ZONES.map((z) => ({
        id: z.id,
        label: z.label,
        words: [...z.words],
        isMain: MAIN_ZONES.includes(z.id),
        builtin: true,
        enabled: !hiddenZones.has(z.id),
      })),
      ...zoneRows
        .filter((z) => !ZONES.some((b) => b.id === z.id))
        .map((z) => ({
          id: z.id,
          label: z.label,
          words: splitKeywords(z.words),
          isMain: z.isMain === 1,
          builtin: false,
          enabled: z.enabled === 1 && !hiddenZones.has(z.id),
        })),
    ];

    const result: PublicAppConfig = { settings, categories, zones };
    configCache.set(key, { value: result, expires: Date.now() + CONFIG_CACHE_TTL_MS });
    return result;
  } catch {
    return {
      settings: DEFAULT_SETTINGS,
      categories: CATEGORIES.map((c) => ({ id: c.id, label: c.label, keywords: [], builtin: true, enabled: true })),
      zones: ZONES.map((z) => ({ id: z.id, label: z.label, words: [...z.words], isMain: MAIN_ZONES.includes(z.id), builtin: true, enabled: true })),
    };
  }
}

export async function saveSettingsPatch(patch: Partial<Record<keyof AppSettings, unknown>>): Promise<AppSettings> {
  const current = await getAppConfig();
  const clean = sanitizeSettingsPatch(patch, current.settings);
  const db = getDb();
  const now = Date.now();
  const entries = Object.entries({ ...clean, lastPublishedAt: now });
  if (entries.length) {
    const stmts = entries.map(([key, val]) =>
      db
        .insert(appSettings)
        .values({ key, value: JSON.stringify(val), updated: now })
        .onConflictDoUpdate({
          target: appSettings.key,
          set: { value: JSON.stringify(val), updated: now },
        })
    );
    await db.batch(stmts as [typeof stmts[number], ...typeof stmts[number][]]);
  }
  invalidateConfigCache();
  return { ...current.settings, ...clean, lastPublishedAt: now };
}

export async function resetAllSettings(): Promise<AppSettings> {
  await ensureDb();
  await getDb().delete(appSettings).where(ne(appSettings.key, SCHEMA_VERSION_KEY));
  invalidateConfigCache();
  return DEFAULT_SETTINGS;
}

export async function upsertCustomCategory(input: { id: string; label: string; keywords: string; enabled: boolean }) {
  await ensureDb();
  await getDb()
    .insert(customCategories)
    .values({
      id: input.id,
      label: input.label,
      keywords: input.keywords,
      enabled: input.enabled ? 1 : 0,
      sortOrder: 100,
      created: Date.now(),
    })
    .onConflictDoUpdate({
      target: customCategories.id,
      set: { label: input.label, keywords: input.keywords, enabled: input.enabled ? 1 : 0 },
    });
  invalidateConfigCache();
}

export async function deleteCustomCategory(id: string) {
  await ensureDb();
  await getDb().delete(customCategories).where(eq(customCategories.id, id));
  invalidateConfigCache();
}

export async function upsertCustomZone(input: { id: string; label: string; words: string; isMain: boolean; enabled: boolean }) {
  await ensureDb();
  await getDb()
    .insert(customZones)
    .values({
      id: input.id,
      label: input.label,
      words: input.words,
      isMain: input.isMain ? 1 : 0,
      enabled: input.enabled ? 1 : 0,
      created: Date.now(),
    })
    .onConflictDoUpdate({
      target: customZones.id,
      set: { label: input.label, words: input.words, isMain: input.isMain ? 1 : 0, enabled: input.enabled ? 1 : 0 },
    });
  invalidateConfigCache();
}

export async function deleteCustomZone(id: string) {
  await ensureDb();
  await getDb().delete(customZones).where(eq(customZones.id, id));
  invalidateConfigCache();
}

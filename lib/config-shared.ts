/** Browser- and server-safe defaults and types for live UnLost configuration. */
import { CATEGORIES, MAIN_ZONES, TAG_PRESETS, ZONES } from "./campus";
import { PLACES, type Place } from "./campus-map";

export interface CategoryDef {
  id: string;
  label: string;
  keywords: string[];
  builtin: boolean;
  enabled: boolean;
}

export interface ZoneDef {
  id: string;
  label: string;
  words: string[];
  isMain: boolean;
  builtin: boolean;
  enabled: boolean;
}

export interface PlaceOverride {
  label?: string;
  note?: string;
  group?: Place["group"];
  zone?: string;
}

export interface CustomPlace {
  id: string;
  label: string;
  group: Place["group"];
  zone: string;
  note: string;
  x: number;
  y: number;
}

export interface PlaceTransform {
  dx?: number;
  dy?: number;
  dz?: number;
  scale?: number;
  rotY?: number;
}

export type CustomObjectKind = "building" | "dome" | "kiosk" | "tree" | "lamp" | "bench" | "pin";

export interface CustomMapObject {
  id: string;
  kind: CustomObjectKind;
  label: string;
  note: string;
  zone: string;
  group: Place["group"];
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  rotY: number;
  scale: number;
  color: string;
}

export type SiteThemeId = "petrol" | "obsidian" | "sapphire" | "emerald" | "plum" | "charcoal";

export interface SiteThemeDef {
  id: SiteThemeId;
  name: string;
  tagline: string;
  ink: string;
  night: string;
  deep: string;
  mid: string;
  bone: string;
  mute: string;
  hot: string;
  hotHi: string;
  hotText: string;
  glowHot: string;
  glowSoft: string;
  hotSoft: string;
  hotBorder: string;
}

export const SITE_THEMES: readonly SiteThemeDef[] = [
  {
    id: "petrol",
    name: "Petrol & Vermilion",
    tagline: "Signature deep teal with punchy vermilion orange",
    ink: "#061014",
    night: "#071419",
    deep: "#0c2c35",
    mid: "#195663",
    bone: "#efece4",
    mute: "#a3b1b1",
    hot: "#ff4f24",
    hotHi: "#ff7249",
    hotText: "#1b0803",
    glowHot: "rgba(255, 79, 36, 0.36)",
    glowSoft: "rgba(96, 214, 222, 0.14)",
    hotSoft: "rgba(255, 79, 36, 0.14)",
    hotBorder: "rgba(255, 79, 36, 0.38)",
  },
  {
    id: "obsidian",
    name: "Obsidian & Amber",
    tagline: "Warm Leica black carbon with molten gold-amber",
    ink: "#09090b",
    night: "#0d0c0a",
    deep: "#1c1710",
    mid: "#3a2b18",
    bone: "#f4f1ea",
    mute: "#b2aa9c",
    hot: "#f59e0b",
    hotHi: "#fbbf24",
    hotText: "#170e02",
    glowHot: "rgba(245, 158, 11, 0.30)",
    glowSoft: "rgba(251, 191, 36, 0.12)",
    hotSoft: "rgba(245, 158, 11, 0.14)",
    hotBorder: "rgba(245, 158, 11, 0.38)",
  },
  {
    id: "sapphire",
    name: "Midnight Sapphire & Sky",
    tagline: "Deep aerospace navy with electric sky-cyan",
    ink: "#040812",
    night: "#060e1f",
    deep: "#0c2042",
    mid: "#173c73",
    bone: "#edf2f9",
    mute: "#9fb0c8",
    hot: "#38bdf8",
    hotHi: "#7dd3fc",
    hotText: "#031521",
    glowHot: "rgba(56, 189, 248, 0.28)",
    glowSoft: "rgba(125, 211, 252, 0.13)",
    hotSoft: "rgba(56, 189, 248, 0.14)",
    hotBorder: "rgba(56, 189, 248, 0.38)",
  },
  {
    id: "emerald",
    name: "Smoked Emerald & Mint",
    tagline: "Rich forest obsidian with calm luminous mint",
    ink: "#040f0b",
    night: "#061712",
    deep: "#0c2e24",
    mid: "#16503f",
    bone: "#ecf5f1",
    mute: "#9ab5ab",
    hot: "#34d399",
    hotHi: "#6ee7b7",
    hotText: "#021a12",
    glowHot: "rgba(52, 211, 153, 0.26)",
    glowSoft: "rgba(110, 231, 183, 0.12)",
    hotSoft: "rgba(52, 211, 153, 0.14)",
    hotBorder: "rgba(52, 211, 153, 0.38)",
  },
  {
    id: "plum",
    name: "Velvet Plum & Coral",
    tagline: "Refined evening aubergine with warm coral-rose",
    ink: "#0b0711",
    night: "#120c1c",
    deep: "#241638",
    mid: "#42255c",
    bone: "#f4eff6",
    mute: "#b2a4be",
    hot: "#fb7185",
    hotHi: "#fda4af",
    hotText: "#23040a",
    glowHot: "rgba(251, 113, 133, 0.30)",
    glowSoft: "rgba(192, 132, 252, 0.13)",
    hotSoft: "rgba(251, 113, 133, 0.14)",
    hotBorder: "rgba(251, 113, 133, 0.38)",
  },
  {
    id: "charcoal",
    name: "Matte Charcoal & Crimson",
    tagline: "Bold monochrome graphite with industrial signal red",
    ink: "#09090b",
    night: "#111013",
    deep: "#1e1618",
    mid: "#3b1f23",
    bone: "#f3f3f4",
    mute: "#a8a8b0",
    hot: "#ef4444",
    hotHi: "#f87171",
    hotText: "#1f0404",
    glowHot: "rgba(239, 68, 68, 0.32)",
    glowSoft: "rgba(248, 113, 113, 0.11)",
    hotSoft: "rgba(239, 68, 68, 0.14)",
    hotBorder: "rgba(239, 68, 68, 0.38)",
  },
];

export const getSiteTheme = (id?: string): SiteThemeDef =>
  SITE_THEMES.find((t) => t.id === id) ?? SITE_THEMES[0];

export const THEME_CSS_KEYS = [
  "--ink",
  "--night",
  "--deep",
  "--petrol",
  "--hero-mid",
  "--bone",
  "--mute",
  "--hot",
  "--hot-hi",
  "--hot-text",
  "--glow-hot",
  "--glow-soft",
  "--hot-soft",
  "--hot-border",
] as const;

export function buildThemeCssVars(themeId?: string, accentOverride?: string): {
  theme: SiteThemeDef;
  vars: Record<(typeof THEME_CSS_KEYS)[number], string>;
} {
  const t = getSiteTheme(themeId);
  const accent = /^#[0-9a-f]{6}$/i.test(accentOverride ?? "") ? (accentOverride as string) : "";
  return {
    theme: t,
    vars: {
      "--ink": t.ink,
      "--night": t.night,
      "--deep": t.deep,
      "--petrol": t.mid,
      "--hero-mid": t.mid,
      "--bone": t.bone,
      "--mute": t.mute,
      "--hot": accent || t.hot,
      "--hot-hi": accent ? `color-mix(in srgb, ${accent} 80%, white)` : t.hotHi,
      "--hot-text": t.hotText,
      "--glow-hot": accent ? `color-mix(in srgb, ${accent} 32%, transparent)` : t.glowHot,
      "--glow-soft": t.glowSoft,
      "--hot-soft": accent ? `color-mix(in srgb, ${accent} 14%, transparent)` : t.hotSoft,
      "--hot-border": accent ? `color-mix(in srgb, ${accent} 40%, transparent)` : t.hotBorder,
    },
  };
}

export type BannerTone = "accent" | "amber" | "mint" | "neutral";
export type BannerPlacement = "hero" | "top";

export interface AppSettings {
  siteName: string;
  campusLabel: string;
  theme: SiteThemeId;
  accentOverride: string;
  heroLines: [string, string, string, string];
  heroSubtext: string;
  heroSearchPlaceholder: string;
  boardSearchPlaceholder: string;
  lostButtonLabel: string;
  foundButtonLabel: string;
  casesTitle: string;
  emptyCasesTitle: string;
  emptyCasesText: string;
  storyTitle: string;
  tagsTitle: string;
  tagsSubtext: string;
  tagsCtaLabel: string;
  featuresTitle: string;
  footerHeadline: string;
  footerCredit: string;
  bannerEnabled: boolean;
  bannerText: string;
  bannerTone: BannerTone;
  bannerPlacement: BannerPlacement;
  bannerLinkLabel: string;
  bannerLinkUrl: string;
  showMarquee: boolean;
  showRetrace: boolean;
  showTorch: boolean;
  showStory: boolean;
  showTagsSection: boolean;
  showFeaturesSection: boolean;
  featuresOpenDefault: boolean;
  showHeroKbd: boolean;
  maintenanceMode: boolean;
  maintenanceMessage: string;
  allowNewReports: boolean;
  allowClaims: boolean;
  allowQrTags: boolean;
  maxClaimAttempts: number;
  rateLimitReportsPerHour: number;
  rateLimitSearchesPerMin: number;
  rateLimitQrPerHour: number;
  matchPhotoThreshold: number;
  matchStrongThreshold: number;
  matchLookThreshold: number;
  qrPresets: string[];
  ledItems: [string, string][];
  hiddenCategories: string[];
  hiddenZones: string[];
  mapDefaultNight: boolean;
  mapDefaultFlat: boolean;
  mapShowLabels: boolean;
  mapShowAreas: boolean;
  mapSunIntensity: number;
  mapMarkerColor: string;
  mapHiddenPlaces: string[];
  mapPlaceOverrides: Record<string, PlaceOverride>;
  mapPlaceTransforms: Record<string, PlaceTransform>;
  mapCustomPlaces: CustomPlace[];
  mapCustomObjects: CustomMapObject[];
  lastPublishedAt: number;
}

export interface PublicAppConfig {
  settings: AppSettings;
  categories: CategoryDef[];
  zones: ZoneDef[];
}

export const DEFAULT_LED_ITEMS: [string, string][] = [
  ["ABV-IIITM", "Lost & Found"],
  ["One place", "Every hostel & batch"],
  ["Search by", "Photo or words"],
  ["Prove it", "Hidden clue only"],
  ["Collect with", "One-use pickup code"],
  ["Protect items", "Revocable QR tags"],
  ["Verified", "@iiitm.ac.in only"],
  ["Built by", "Team Kinetix"],
];

export const DEFAULT_SETTINGS: AppSettings = {
  siteName: "UnLost",
  campusLabel: "ABV-IIITM Gwalior",
  theme: "petrol",
  accentOverride: "",
  heroLines: ["Lost on", "campus.", "Found in", "one place."],
  heroSubtext:
    "One lost and found for every batch and hostel at ABV-IIITM. Describe it in your own words or show us a photo, then prove it’s yours with a detail only you know.",
  heroSearchPlaceholder: "What did you lose?",
  boardSearchPlaceholder: "Try “something for maths”",
  lostButtonLabel: "I lost something",
  foundButtonLabel: "I found something",
  casesTitle: "Latest cases",
  emptyCasesTitle: "Nothing here yet",
  emptyCasesText:
    "Post it as lost and we’ll keep comparing it with every new report. You’ll get an alert when something looks like yours.",
  storyTitle: "How a calculator gets home",
  tagsTitle: "Tag it before you lose it",
  tagsSubtext:
    "Stick a QR tag on anything you’d hate to lose. Whoever finds it scans, taps where they found it, and you get the alert. They never see your name, number or room.",
  tagsCtaLabel: "Make a tag",
  featuresTitle: "What can you do here?",
  footerHeadline: "Every item gets home",
  footerCredit: "Team Kinetix: Kumaresh and Komal Sharma",
  bannerEnabled: false,
  bannerText: "",
  bannerTone: "accent",
  bannerPlacement: "hero",
  bannerLinkLabel: "",
  bannerLinkUrl: "",
  showMarquee: true,
  showRetrace: true,
  showTorch: true,
  showStory: true,
  showTagsSection: true,
  showFeaturesSection: true,
  featuresOpenDefault: false,
  showHeroKbd: true,
  maintenanceMode: false,
  maintenanceMessage: "UnLost is temporarily unavailable for maintenance. Check back shortly — everything you reported stays safe.",
  allowNewReports: true,
  allowClaims: true,
  allowQrTags: true,
  maxClaimAttempts: 3,
  rateLimitReportsPerHour: 12,
  rateLimitSearchesPerMin: 60,
  rateLimitQrPerHour: 15,
  matchPhotoThreshold: 0.155,
  matchStrongThreshold: 0.2,
  matchLookThreshold: 0.7,
  qrPresets: [...TAG_PRESETS],
  ledItems: DEFAULT_LED_ITEMS.map(([a, b]) => [a, b]),
  hiddenCategories: [],
  hiddenZones: [],
  mapDefaultNight: false,
  mapDefaultFlat: false,
  mapShowLabels: true,
  mapShowAreas: true,
  mapSunIntensity: 3.6,
  mapMarkerColor: "#ff6a3d",
  mapHiddenPlaces: [],
  mapPlaceOverrides: {},
  mapPlaceTransforms: {},
  mapCustomPlaces: [],
  mapCustomObjects: [],
  lastPublishedAt: 0,
};

export interface AdminPreset {
  id: string;
  label: string;
  desc: string;
  tint: string;
  patch: Partial<AppSettings>;
}

export const ADMIN_PRESETS: AdminPreset[] = [
  {
    id: "open-live",
    label: "Open Live",
    desc: "Normal campus mode — reports, claims & QR tags open, banner off, daytime map.",
    tint: "#64e3ac",
    patch: {
      maintenanceMode: false,
      maintenanceMessage: DEFAULT_SETTINGS.maintenanceMessage,
      allowNewReports: true,
      allowClaims: true,
      allowQrTags: true,
      bannerEnabled: false,
      bannerText: DEFAULT_SETTINGS.bannerText,
      mapDefaultNight: false,
      mapShowLabels: DEFAULT_SETTINGS.mapShowLabels,
      mapShowAreas: DEFAULT_SETTINGS.mapShowAreas,
      mapSunIntensity: DEFAULT_SETTINGS.mapSunIntensity,
      mapMarkerColor: DEFAULT_SETTINGS.mapMarkerColor,
      maxClaimAttempts: DEFAULT_SETTINGS.maxClaimAttempts,
      rateLimitReportsPerHour: DEFAULT_SETTINGS.rateLimitReportsPerHour,
      matchPhotoThreshold: DEFAULT_SETTINGS.matchPhotoThreshold,
      matchStrongThreshold: DEFAULT_SETTINGS.matchStrongThreshold,
    },
  },
  {
    id: "exam-rush",
    label: "Exam Rush",
    desc: "Higher report limits, tighter match alerts, amber banner reminding students to check desks.",
    tint: "#ffbf60",
    patch: {
      maintenanceMode: false,
      allowNewReports: true,
      allowClaims: true,
      allowQrTags: true,
      bannerEnabled: true,
      bannerText: "Exam week: calculators, ID cards & earbuds turn up fast at Academic Block Ground Desk.",
      rateLimitReportsPerHour: 30,
      matchPhotoThreshold: 0.145,
      matchStrongThreshold: 0.18,
      mapMarkerColor: "#ffbf60",
    },
  },
  {
    id: "testing-lockdown",
    label: "Testing Lockdown",
    desc: "Maintenance ON — only admins can post or claim while testing live changes.",
    tint: "#ff4f24",
    patch: {
      maintenanceMode: true,
      maintenanceMessage: "Team Kinetix is running a quick live tune-up. We’ll be back shortly.",
      bannerEnabled: true,
      bannerText: "Live testing window in progress — submissions temporarily paused.",
      allowNewReports: false,
      allowClaims: false,
    },
  },
  {
    id: "night-campus",
    label: "Night Campus",
    desc: "Switches default 3D map to illuminated night mode with cyan-amber accent trail.",
    tint: "#7fe3df",
    patch: {
      mapDefaultNight: true,
      mapShowLabels: true,
      mapShowAreas: true,
      mapSunIntensity: 2.2,
      mapMarkerColor: "#7fe3df",
    },
  },
];

export function isPresetActive(preset: AdminPreset, settings: AppSettings): boolean {
  return (Object.keys(preset.patch) as (keyof AppSettings)[]).every((key) => {
    const target = preset.patch[key];
    const current = settings[key];
    if (typeof target === "string" && typeof current === "string") {
      return target.trim().toLowerCase() === current.trim().toLowerCase();
    }
    return current === target;
  });
}

/** Builds a patch that restores only the settings controlled by one preset (or all special presets) back to defaults. */
export function getPresetResetPatch(presetId?: string): Partial<AppSettings> {
  const targets = presetId
    ? ADMIN_PRESETS.filter((p) => p.id === presetId)
    : ADMIN_PRESETS.filter((p) => p.id !== "open-live");
  const patch: Record<string, unknown> = {};
  for (const preset of targets) {
    for (const key of Object.keys(preset.patch) as (keyof AppSettings)[]) {
      patch[key] = DEFAULT_SETTINGS[key];
    }
  }
  return patch as Partial<AppSettings>;
}

export const DEFAULT_PUBLIC_CONFIG: PublicAppConfig = {
  settings: DEFAULT_SETTINGS,
  categories: CATEGORIES.map((c) => ({
    id: c.id,
    label: c.label,
    keywords: [],
    builtin: true,
    enabled: true,
  })),
  zones: ZONES.map((z) => ({
    id: z.id,
    label: z.label,
    words: [...z.words],
    isMain: MAIN_ZONES.includes(z.id),
    builtin: true,
    enabled: true,
  })),
};

export const PLACE_GROUPS: Place["group"][] = ["study", "stay", "play", "homes", "more"];

export function splitKeywords(input: string): string[] {
  return [...new Set(input.toLowerCase().split(/[,\n]+/).map((s) => s.trim()).filter(Boolean))];
}

export function slugId(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 32);
}

/** Merges built-in places with admin overrides, hidden list, and custom pins. */
export function resolvePlaces(settings: AppSettings): (Place & { custom?: boolean; x?: number; y?: number })[] {
  const hidden = new Set(settings.mapHiddenPlaces);
  const builtins = PLACES.filter((p) => !hidden.has(p.id)).map((p) => {
    const ov = settings.mapPlaceOverrides[p.id];
    if (!ov) return p;
    return {
      ...p,
      label: ov.label?.trim() || p.label,
      note: ov.note?.trim() || p.note,
      group: ov.group && PLACE_GROUPS.includes(ov.group) ? ov.group : p.group,
      zone: ov.zone?.trim() || p.zone,
    };
  });
  const customs = settings.mapCustomPlaces
    .filter((cp) => !hidden.has(cp.id))
    .map((cp) => ({
      id: cp.id,
      label: cp.label,
      group: PLACE_GROUPS.includes(cp.group) ? cp.group : "more",
      zone: cp.zone,
      note: cp.note,
      custom: true,
      x: cp.x,
      y: cp.y,
    }));
  const customObjs = (settings.mapCustomObjects ?? [])
    .filter((obj) => !hidden.has(obj.id) && obj.label.trim() && obj.kind !== "tree" && obj.kind !== "lamp" && obj.kind !== "bench")
    .map((obj) => ({
      id: obj.id,
      label: obj.label,
      group: PLACE_GROUPS.includes(obj.group) ? obj.group : "more",
      zone: obj.zone || "academic",
      note: obj.note,
      custom: true,
      x: obj.x,
      y: obj.z,
    }));
  return [...builtins, ...customs, ...customObjs];
}

export function resolveZoneLabel(id: string, zones?: ZoneDef[]): string {
  const found = zones?.find((z) => z.id === id);
  if (found) return found.label;
  return ZONES.find((z) => z.id === id)?.label ?? "Campus";
}

export function safeBannerUrl(input: unknown): string {
  const s = String(input ?? "").trim().slice(0, 240);
  if (!s) return "";
  if (s.startsWith("/") && !s.startsWith("//")) return s;
  try {
    const parsed = new URL(s);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.href : "";
  } catch {
    return "";
  }
}

export function safeHexColor(input: unknown, fallback: string): string {
  const s = String(input ?? "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

"use client";

import { TestLauncher } from "../../components/TestMode";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnnouncementBanner } from "../../components/AnnouncementBanner";
import { usePointerFrame } from "../../components/motion";
import { QrCode } from "../../components/QrCode";
import { ago, api, messageOf } from "../../lib/client";
import { ADMIN_PRESETS, isPresetActive, SITE_THEMES, slugId, type AppSettings, type PublicAppConfig } from "../../lib/config-shared";
import { AdminMapStudio } from "./AdminMapStudio";

type Tab = "overview" | "data" | "taxonomy" | "map" | "qr" | "settings" | "preview" | "users";
type SettingsTab = "brand" | "copy" | "sections" | "rules" | "tickers";

const SETTINGS_TABS: { id: SettingsTab; label: string; keywords: string }[] = [
  { id: "brand", label: "Theme & Brand", keywords: "theme color accent override brand site name campus footer credit" },
  { id: "copy", label: "Page Copy", keywords: "hero lines subtext search placeholder buttons lost found cases empty story tags features footer headline copy text" },
  { id: "sections", label: "Sections & Banner", keywords: "banner announcement tone link top hero maintenance hide show section marquee retrace torch story tags features kbd" },
  { id: "rules", label: "Rules & AI", keywords: "allow reports claims qr tags rate limit attempts clip matching threshold" },
  { id: "tickers", label: "Tickers & QR", keywords: "qr presets location scan led ticker marquee phrases" },
];

interface AdminReport {
  id: string; caseCode: string; owner: string; title: string; category: string; place: string;
  zone: string; kind: string; date: string; timeApprox: string; details: string; hiddenClue: string;
  deskLocation: string; email: string; status: string; created: number; hasPhoto: number;
}

interface AdminPayload {
  me: string;
  admins: string[];
  counts: {
    reports: number; lost: number; found: number; open: number; returned: number; seeded: number;
    claims: number; qrTags: number; qrAlerts: number; notifications: number; events: number;
    stamps: number; users: number; sessions: number; pushSubscriptions: number; rateLimits: number;
    customCategories: number; customZones: number; caseCounter: number;
  };
  testCounts?: {
    reports: number; lost: number; found: number; open: number; returned: number; seeded: number;
    claims: number; qrTags: number; notifications: number; stamps: number; rateLimits: number;
  } | null;
  env: {
    pushEnabled: boolean; mailEnabled: boolean; storageMode: string; firebaseReady: boolean; demoMode: boolean; dbBound: boolean;
  };
  config: PublicAppConfig;
  reports: AdminReport[];
  claims: {
    id: string; reportId: string; claimantEmail: string; answer: string; status: string;
    pickupCode: string; codeUsed: number; codeChecked: number; created: number;
  }[];
  tags: {
    id: string; tagCode: string; token: string; label: string; ownerEmail: string; active: number; created: number;
  }[];
  notifications: { id: string; email: string; kind: string; title: string; body: string; read: number; created: number }[];
  qrAlerts: { id: string; tagCode: string; location: string; created: number }[];
  events: { id: string; reportId: string; note: string; created: number }[];
  audit: { id: string; adminEmail: string; action: string; summary: string; created: number }[];
  users: { email: string; name: string; isAdmin: boolean; reports: number; claims: number; rejectedClaims?: number; flagged?: boolean; push: boolean }[];
}

interface ConfirmSpec {
  title: string;
  body: string;
  phrase?: string;
  scope: string;
}

const TABS: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" },
  { id: "data", label: "Data & Wipe" },
  { id: "taxonomy", label: "Categories & Zones" },
  { id: "map", label: "Map Studio" },
  { id: "qr", label: "QR Studio" },
  { id: "settings", label: "All Settings" },
  { id: "preview", label: "Live Preview" },
  { id: "users", label: "Users & Audit" },
];

export function AdminPanel({ onConfigChanged, toast, displayName }: { onConfigChanged: () => Promise<void>; toast: (t: string) => void; displayName?: string }) {
  const [tab, setTab] = useState<Tab>("overview");
  const [settingsTab, setSettingsTab] = useState<SettingsTab>("brand");
  const [settingsQuery, setSettingsQuery] = useState("");
  const [deleteTarget, setDeleteTarget] = useState<AdminReport | null>(null);
  const [data, setData] = useState<AdminPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null);
  const [confirmText, setConfirmText] = useState("");
  const [resetCounterOpt, setResetCounterOpt] = useState(true);
  const [resetSettingsOpt, setResetSettingsOpt] = useState(false);

  // Ambient hero pointer glow
  const glow = useRef<HTMLElement>(null);
  const light = usePointerFrame((_el, x, y, bounds) => {
    if (glow.current) glow.current.style.transform = `translate3d(${(x - 0.7) * bounds.width}px, ${(y - 0.4) * bounds.height}px, 0)`;
  });

  // Data tab filters & bulk selection & report editor
  const [repQuery, setRepQuery] = useState("");
  const [repKind, setRepKind] = useState<"all" | "Lost" | "Found" | "seeded">("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<AdminReport | null>(null);

  // Taxonomy inputs
  const [catLabel, setCatLabel] = useState("");
  const [catId, setCatId] = useState("");
  const [catWords, setCatWords] = useState("");
  const [zoneLabel, setZoneLabel] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [zoneWords, setZoneWords] = useState("");
  const [zoneMain, setZoneMain] = useState(false);
  const [editingCat, setEditingCat] = useState<{ id: string; label: string; keywords: string } | null>(null);

  // QR Studio
  const [qrLabel, setQrLabel] = useState("");

  // Live Preview
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [previewKey, setPreviewKey] = useState(0);

  // Alert sender
  const [alertTarget, setAlertTarget] = useState("me");
  const [alertTitle, setAlertTitle] = useState("UnLost admin test");
  const [alertBody, setAlertBody] = useState("Push & in-app alert pipeline is live.");
  const [bcAudience, setBcAudience] = useState<"open-reports" | "all-users">("open-reports");
  const [bcTitle, setBcTitle] = useState("");
  const [bcBody, setBcBody] = useState("");
  const [bcArmed, setBcArmed] = useState(false);

  // Settings draft & global dirty tracking
  const [draft, setDraft] = useState<AppSettings | null>(null);
  const [qrPresetsText, setQrPresetsText] = useState("");
  const [ledText, setLedText] = useState("");
  const [baselineSettingsJson, setBaselineSettingsJson] = useState("");
  const [mapDirty, setMapDirty] = useState(false);
  const mapSaveRef = useRef<(() => Promise<void>) | null>(null);

  const handleMapDirtyChange = useCallback((d: boolean, saveFn: () => Promise<void>) => {
    setMapDirty(d);
    mapSaveRef.current = saveFn;
  }, []);

  const syncDraft = (cfg: PublicAppConfig) => {
    const qr = cfg.settings.qrPresets.join("\n");
    const led = cfg.settings.ledItems.map(([a, b]) => `${a} | ${b}`).join("\n");
    setDraft(cfg.settings);
    setQrPresetsText(qr);
    setLedText(led);
    setBaselineSettingsJson(JSON.stringify({ s: cfg.settings, qr, led }));
  };

  const settingsDirty = useMemo(() => {
    if (!draft || !baselineSettingsJson) return false;
    return JSON.stringify({ s: draft, qr: qrPresetsText, led: ledText }) !== baselineSettingsJson;
  }, [draft, qrPresetsText, ledText, baselineSettingsJson]);

  const anyDirty = settingsDirty || mapDirty;

  const fetchPanel = useCallback(() =>
    api<AdminPayload>("/api/admin")
      .then((payload) => {
        setData(payload);
        syncDraft(payload.config);
      })
      .catch((error) => setError(messageOf(error)))
      .finally(() => setLoading(false)), []);

  useEffect(() => { void fetchPanel(); }, [fetchPanel]);

  const load = () => {
    setLoading(true);
    setError("");
    return fetchPanel();
  };

  useEffect(() => {
    if (!editing && !confirm && !deleteTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { setEditing(null); setConfirm(null); setDeleteTarget(null); setConfirmText(""); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editing, confirm, deleteTarget]);

  const restoreBackupFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as Record<string, unknown>;
      await act({ action: "restore-config", backup: parsed }, "Config restored from JSON backup & deployed live");
    } catch (err) {
      toast(err instanceof Error ? err.message : "Invalid backup JSON file");
    }
  };

  const act = async (body: Record<string, unknown>, okMessage?: string) => {
    setBusy(true);
    try {
      await api("/api/admin", "POST", body);
      await Promise.all([load(), onConfigChanged()]);
      setPreviewKey((k) => k + 1);
      if (okMessage) toast(okMessage);
    } catch (e) {
      toast(messageOf(e));
    } finally {
      setBusy(false);
    }
  };

  const saveSettings = async (patch: Partial<AppSettings>, msg = "Published live immediately") => {
    await act({ action: "save-settings", patch }, msg);
  };

  const saveFullDraft = async () => {
    if (!draft) return;
    const qrPresets = qrPresetsText.split("\n").map((s) => s.trim()).filter(Boolean);
    const ledItems = ledText
      .split("\n")
      .map((line) => {
        const [a, ...rest] = line.split("|");
        return [a?.trim() ?? "", rest.join("|").trim()] as [string, string];
      })
      .filter(([a, b]) => a || b);
    await saveSettings({ ...draft, qrPresets, ledItems }, "All settings deployed live across UnLost");
  };

  const saveAllPending = async () => {
    if (settingsDirty) await saveFullDraft();
    if (mapDirty && mapSaveRef.current) await mapSaveRef.current();
  };

  const filteredReports = useMemo(() => {
    if (!data) return [];
    const q = repQuery.trim().toLowerCase();
    return data.reports.filter((r) => {
      if (repKind === "seeded" && r.owner !== "admin-seed") return false;
      if ((repKind === "Lost" || repKind === "Found") && r.kind !== repKind) return false;
      if (!q) return true;
      return `${r.caseCode} ${r.title} ${r.category} ${r.place} ${r.email} ${r.status}`.toLowerCase().includes(q);
    });
  }, [data, repQuery, repKind]);

  const toggleSelect = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const origin = typeof window !== "undefined" ? window.location.origin : "https://unlost.abv-iiitm.workers.dev";

  if (loading && !data) {
    return (
      <div className="adm-main" style={{ paddingTop: 120 }}>
        <div className="adm-card"><p className="sub">Loading live admin console…</p></div>
      </div>
    );
  }
  if (error && !data) {
    return (
      <div className="adm-main" style={{ paddingTop: 120 }}>
        <div className="adm-card danger"><h2>Couldn’t load admin panel</h2><p className="sub">{error}</p><button className="adm-btn primary" onClick={() => void load()}>Retry</button></div>
      </div>
    );
  }
  if (!data) return null;

  const { counts, env, config } = data;
  const lastPub = config.settings.lastPublishedAt ? ago(config.settings.lastPublishedAt) : "defaults";
  const matchedUser = data.users.find((u) => u.email.toLowerCase() === data.me.toLowerCase());
  const signedInName = (displayName || matchedUser?.name || data.me.split("@")[0]).trim();

  return (
    <>
      {/* Hero Atmosphere */}
      <section className="adm-hero-bg" onPointerMove={light.move}>
        <div className="hero-light" aria-hidden="true"><i ref={glow} /></div>
        <div className="shell adm-hero-in">
          <div>
            <h1 className="adm-hero-title">
              <span><i>Command</i></span>
              <span className="hot"><i>Control.</i></span>
            </h1>
          </div>
          <div style={{ display: "grid", gap: 10, justifyItems: "end" }}>
            <TestLauncher disabled={busy || anyDirty} onSandboxChanged={() => void load()} />
            {anyDirty ? (
              <button className="pill spark" disabled={busy} onClick={() => void saveAllPending()}>
                {busy ? "Deploying…" : "Save & deploy live"} <span className="ar" />
              </button>
            ) : config.settings.maintenanceMode ? (
              <span className="adm-live-chip">
                <span className="adm-dot warn" />
                Maintenance ON · Admins only
              </span>
            ) : null}
            <span style={{ fontSize: 12.5, color: "#b6c7c8" }}>
              Last published: {lastPub} · Signed in as {signedInName}
            </span>
          </div>
        </div>
      </section>

      {/* Scrolling LED Telemetry Ticker (exact website .board / .led) */}
      <div className="board" aria-hidden="true">
        <div className="led">
          {[0, 1].map((k) => (
            <span key={k}>
              {[
                ["Reports", `${counts.reports}`],
                ["Open", `${counts.open}`],
                ["Claims", `${counts.claims}`],
                ["QR Tags", `${counts.qrTags}`],
                ["Users", `${counts.users}`],
                ["Web Push", env.pushEnabled ? "Active" : "Off"],
                ["Storage", env.storageMode.includes("R2") ? "R2" : "D1 Free"],
                ["Mode", config.settings.maintenanceMode ? "Lockdown" : "Live"],
              ].map(([lead, accent]) => (
                <span key={`${k}-${lead}`}>{lead} <em>{accent}</em><b>/</b></span>
              ))}
            </span>
          ))}
        </div>
      </div>

      <main className="adm-main">
        <nav className="adm-tabs" role="tablist" aria-label="Admin sections">
          {TABS.map((t) => {
            const countBadge =
              t.id === "data" ? counts.reports
              : t.id === "qr" ? counts.qrTags
              : t.id === "users" ? counts.users
              : null;
            return (
              <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
                <span>{t.label}</span>
                {countBadge !== null && <em className="adm-tab-count">{countBadge}</em>}
              </button>
            );
          })}
        </nav>

        {/* ============ OVERVIEW & PRESETS ============ */}
        {tab === "overview" && (
          <div className="adm-panel-in">
            {(() => {
              const hiddenSections = [
                config.settings.showMarquee,
                config.settings.showRetrace,
                config.settings.showTorch,
                config.settings.showStory,
                config.settings.showTagsSection,
                config.settings.showFeaturesSection,
              ].filter((v) => !v).length;
              const openSettings = (sub: SettingsTab) => { setSettingsTab(sub); setSettingsQuery(""); setTab("settings"); };
              return (
                <div className="adm-quick-strip" aria-label="Live website switches">
                  <button type="button" className="adm-chip-link" onClick={() => openSettings("brand")}>
                    Theme: <b>{SITE_THEMES.find((t) => t.id === config.settings.theme)?.name.split(" ")[0] ?? config.settings.theme}</b>
                  </button>
                  <button type="button" className={`adm-chip-link ${config.settings.bannerEnabled ? "hot" : ""}`} onClick={() => openSettings("sections")}>
                    Banner: <b>{config.settings.bannerEnabled ? "ON" : "Off"}</b>
                  </button>
                  <button type="button" className={`adm-chip-link ${config.settings.maintenanceMode ? "warn" : ""}`} onClick={() => openSettings("sections")}>
                    Maintenance: <b>{config.settings.maintenanceMode ? "ON" : "Off"}</b>
                  </button>
                  <button type="button" className={`adm-chip-link ${hiddenSections > 0 ? "warn" : ""}`} onClick={() => openSettings("sections")}>
                    Sections: <b>{hiddenSections === 0 ? "All shown" : `${hiddenSections} hidden`}</b>
                  </button>
                  <button type="button" className={`adm-chip-link ${!config.settings.allowNewReports ? "warn" : ""}`} onClick={() => openSettings("rules")}>
                    Reports: <b>{config.settings.allowNewReports ? "Open" : "Paused"}</b>
                  </button>
                  <button type="button" className={`adm-chip-link ${!config.settings.allowClaims ? "warn" : ""}`} onClick={() => openSettings("rules")}>
                    Claims: <b>{config.settings.allowClaims ? "Open" : "Paused"}</b>
                  </button>
                  <button type="button" className={`adm-chip-link ${!config.settings.allowQrTags ? "warn" : ""}`} onClick={() => openSettings("rules")}>
                    QR Tags: <b>{config.settings.allowQrTags ? "Open" : "Paused"}</b>
                  </button>
                </div>
              );
            })()}
            <div className="adm-stats">
              <div className="adm-stat hot"><span>Total Reports</span><strong>{counts.reports}</strong></div>
              <div className="adm-stat"><span>Lost</span><strong>{counts.lost}</strong></div>
              <div className="adm-stat"><span>Found</span><strong>{counts.found}</strong></div>
              <div className="adm-stat ok"><span>Open Cases</span><strong>{counts.open}</strong></div>
              <div className="adm-stat"><span>Returned</span><strong>{counts.returned}</strong></div>
              <div className="adm-stat"><span>Test Seeds</span><strong>{counts.seeded}</strong></div>
              <div className="adm-stat"><span>Claims</span><strong>{counts.claims}</strong></div>
              <div className="adm-stat"><span>QR Tags / Scans</span><strong>{counts.qrTags}/{counts.qrAlerts}</strong></div>
              <div className="adm-stat"><span>Users / Push</span><strong>{counts.users}/{counts.pushSubscriptions}</strong></div>
              <div className="adm-stat"><span>Custom Cats/Zones</span><strong>{counts.customCategories}/{counts.customZones}</strong></div>
              <div className="adm-stat"><span>Active Sessions</span><strong>{counts.sessions}</strong></div>
              <div className="adm-stat"><span>Next Case #</span><strong>UL-{String(counts.caseCounter + 1).padStart(3, "0")}</strong></div>
            </div>

            <section className="adm-card">
              {(() => {
                const activeSpecial = ADMIN_PRESETS.filter(
                  (p) => p.id !== "open-live" && isPresetActive(p, data.config.settings)
                );
                return (
                  <>
                    <div className="adm-between">
                      <div className="adm-card-head">
                        <h2>One-Click Live Presets</h2>
                        <p className="sub">Switch site modes, banners, limits, and 3D map moods instantly — click an active preset again to turn it off.</p>
                      </div>
                      {activeSpecial.length > 0 && (
                        <button
                          type="button"
                          className="adm-btn"
                          disabled={busy}
                          onClick={() => void act({ action: "clear-preset" }, "Active preset turned off")}
                        >
                          Turn off {activeSpecial.length === 1 ? activeSpecial[0].label : "active presets"}
                        </button>
                      )}
                    </div>
                    <div className="adm-presets">
                      {ADMIN_PRESETS.map((p) => {
                        const isOpenLive = p.id === "open-live";
                        const active = isOpenLive
                          ? activeSpecial.length === 0 && isPresetActive(p, data.config.settings)
                          : isPresetActive(p, data.config.settings);
                        return (
                          <button
                            key={p.id}
                            type="button"
                            className={`adm-preset ${active ? "active" : ""}`}
                            style={{ "--preset-tint": p.tint } as React.CSSProperties}
                            aria-pressed={active}
                            disabled={busy}
                            onClick={() => {
                              if (active && !isOpenLive) {
                                void act({ action: "clear-preset", presetId: p.id }, `Preset "${p.label}" turned off`);
                              } else {
                                void act({ action: "apply-preset", presetId: p.id }, `Preset "${p.label}" deployed live`);
                              }
                            }}
                          >
                            <div className="adm-preset-top">
                              <b>{p.label}</b>
                              {active && <em className="adm-preset-state">{isOpenLive ? "Active" : "ON · Turn off"}</em>}
                            </div>
                            <span>{p.desc}</span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                );
              })()}
            </section>

            <div className="adm-grid">
              <section className="adm-card">
                <h2>System Health</h2>
                <p className="sub">Live Cloudflare Worker bindings and environment status (no secrets exposed).</p>
                <div className="adm-health">
                  <span className={`adm-pill ${env.dbBound ? "on" : "off"}`}>D1 DB: {env.dbBound ? "Connected" : "Missing"}</span>
                  <span className={`adm-pill ${env.pushEnabled ? "on" : "off"}`}>Web Push (VAPID): {env.pushEnabled ? "Active" : "Off"}</span>
                  <span className={`adm-pill ${env.mailEnabled ? "on" : "off"}`}>Resend Email: {env.mailEnabled ? "Active" : "Not configured"}</span>
                  <span className={`adm-pill ${env.firebaseReady ? "on" : "off"}`}>Firebase Auth: {env.firebaseReady ? "Connected" : "Off"}</span>
                  <span className="adm-pill on">Photos: {env.storageMode}</span>
                  <span className={`adm-pill ${config.settings.maintenanceMode ? "off" : "on"}`}>
                    Site: {config.settings.maintenanceMode ? "Maintenance ON" : "Live"}
                  </span>
                </div>
                <div className="adm-row">
                  <button className="adm-btn" disabled={busy} onClick={() => void load()}>Refresh stats</button>
                  <a className="adm-btn" href="/api/admin?view=export">JSON backup</a>
                  <a className="adm-btn" href="/api/admin?view=csv">Export CSV</a>
                  <label className="adm-btn" style={{ cursor: "pointer" }}>
                    Restore JSON
                    <input type="file" accept="application/json,.json" hidden onChange={(e) => void restoreBackupFile(e)} />
                  </label>
                  <button className="adm-btn light" onClick={() => setTab("preview")}>Preview live site</button>
                </div>
              </section>

              <section className="adm-card">
                <h2>Quick Testing Actions</h2>
                <p className="sub">
                  Seeding and resetting here apply to the <b>isolated Test Mode sandbox only</b> — live student data is never modified.
                  {data.testCounts && (
                    <> Sandbox currently holds <b>{data.testCounts.reports}</b> {data.testCounts.reports === 1 ? "report" : "reports"}, <b>{data.testCounts.claims}</b> claims &amp; <b>{data.testCounts.qrTags}</b> QR tags.</>
                  )}
                </p>
                <div className="adm-row">
                  <button
                    className="adm-btn primary"
                    disabled={busy}
                    onClick={() => void act({ action: "seed-test-data" }, "Seeded 4 sample items in Test Mode only")}
                  >
                    Seed 4 items (Test mode)
                  </button>
                  <button
                    className="adm-btn danger"
                    disabled={busy || (data.testCounts ? data.testCounts.reports === 0 && data.testCounts.claims === 0 && data.testCounts.qrTags === 0 && data.testCounts.notifications === 0 : false)}
                    onClick={() => setConfirm({
                      title: "Reset Test Mode data?",
                      body: "Wipes all reports, claims, QR tags, alerts, stamps, and rate limits inside the isolated Test Mode sandbox (and resets its case counter to UL-001). Live student data is untouched.",
                      scope: "test-mode",
                    })}
                  >
                    Reset test data ({data.testCounts?.reports ?? 0})
                  </button>
                  <button className="adm-btn" disabled={busy} onClick={() => void act({ action: "send-test-alert", target: "me", title: "Test alert from /admin", body: "In-app + Web Push delivery check." }, "Test alert sent to you")}>Ping my alerts</button>
                  <button className="adm-btn" disabled={busy} onClick={() => void act({ action: "run-lifecycle" }, "Lifecycle check completed")}>Run reminders &amp; archive</button>
                  <button className="adm-btn" disabled={busy} onClick={() => void act({ action: "clear-data", scope: "rate-limits", confirm: true }, "Rate limits cleared")}>Clear live rate limits ({counts.rateLimits})</button>
                </div>
              </section>
            </div>
          </div>
        )}

        {/* ============ DATA & DANGER ZONE ============ */}
        {tab === "data" && (
          <div className="adm-panel-in">
            <section className="adm-card danger">
              <div className="adm-between">
                <div className="adm-card-head">
                  <h2>Danger Zone — Clear Data</h2>
                  <p className="sub">Every wipe requires confirmation. Export a JSON backup first if you want a snapshot.</p>
                </div>
                <div className="adm-row">
                  <a className="adm-btn" href="/api/admin?view=csv">Export CSV</a>
                  <a className="adm-btn" href="/api/admin?view=export">Export JSON backup</a>
                </div>
              </div>
              <div className="adm-danger-grid">
                <div className="adm-danger-tile">
                  <div><b>Clear Lost items</b><p>Deletes {counts.lost} Lost reports and linked claims/alerts.</p></div>
                  <button className="adm-btn danger" disabled={busy || !counts.lost} onClick={() => setConfirm({ title: "Clear all Lost items?", body: `Permanently deletes ${counts.lost} Lost reports.`, scope: "lost" })}>Clear Lost ({counts.lost})</button>
                </div>
                <div className="adm-danger-tile">
                  <div><b>Clear Found items</b><p>Deletes {counts.found} Found reports and linked claims/alerts.</p></div>
                  <button className="adm-btn danger" disabled={busy || !counts.found} onClick={() => setConfirm({ title: "Clear all Found items?", body: `Permanently deletes ${counts.found} Found reports.`, scope: "found" })}>Clear Found ({counts.found})</button>
                </div>
                <div className="adm-danger-tile">
                  <div><b>Clear ALL products</b><p>Wipes every Lost & Found report, claim, event, stamp, and match alert.</p></div>
                  <button className="adm-btn primary" disabled={busy} onClick={() => { setResetCounterOpt(true); setConfirm({ title: "Clear ALL Lost & Found data?", body: "Deletes ALL reports, claims, timeline events, thank-you stamps, and match notifications.", phrase: "CLEAR", scope: "products" }); }}>Clear all products</button>
                </div>
                <div className="adm-danger-tile">
                  <div><b>Clear QR tags & scans</b><p>Removes {counts.qrTags} tags and {counts.qrAlerts} scan alerts.</p></div>
                  <button className="adm-btn" disabled={busy} onClick={() => setConfirm({ title: "Clear all QR tags?", body: "Permanently deletes all registered QR tags and scan logs.", scope: "qr" })}>Clear QR data</button>
                </div>
                <div className="adm-danger-tile">
                  <div><b>Clear notifications</b><p>Empties all {counts.notifications} inbox alerts for every user.</p></div>
                  <button className="adm-btn" disabled={busy} onClick={() => setConfirm({ title: "Clear all notifications?", body: "Deletes every alert from every user's inbox.", scope: "notifications" })}>Clear alerts</button>
                </div>
                <div className="adm-danger-tile">
                  <div><b>Sign out other users</b><p>Revokes every active session except yours.</p></div>
                  <button className="adm-btn" disabled={busy} onClick={() => setConfirm({ title: "Sign out all other users?", body: "Deletes every session except yours.", scope: "sessions-other" })}>Sign out others</button>
                </div>
                <div className="adm-danger-tile">
                  <div><b>Full Factory Reset</b><p>Wipes all products, QR tags, alerts, stamps, and resets UL-001.</p></div>
                  <button className="adm-btn primary" disabled={busy} onClick={() => { setResetSettingsOpt(false); setConfirm({ title: "Full Factory Reset", body: "Wipes ALL Lost & Found products, claims, QR tags, alerts, stamps, and rate limits, and resets the case counter to UL-001.", phrase: "RESET", scope: "factory" }); }}>Factory reset</button>
                </div>
              </div>
            </section>

            <section className="adm-card">
              <div className="adm-between">
                <h2>All Reports ({filteredReports.length})</h2>
                <div className="adm-row">
                  <input className="adm-input sm" value={repQuery} onChange={(e) => setRepQuery(e.target.value)} placeholder="Filter code, title, email…" />
                  <select className="adm-select sm" value={repKind} onChange={(e) => setRepKind(e.target.value as typeof repKind)}>
                    <option value="all">All</option>
                    <option value="Found">Found</option>
                    <option value="Lost">Lost</option>
                    <option value="seeded">Test seeds</option>
                  </select>
                </div>
              </div>

              {selected.size > 0 && (
                <div className="adm-bulkbar">
                  <span><b>{selected.size}</b> selected</span>
                  <div className="adm-row">
                    <button className="adm-btn xs" disabled={busy} onClick={async () => { await act({ action: "bulk-reports", reportIds: [...selected], op: "Open" }, "Marked Open"); setSelected(new Set()); }}>Mark Open</button>
                    <button className="adm-btn xs" disabled={busy} onClick={async () => { await act({ action: "bulk-reports", reportIds: [...selected], op: "At desk" }, "Marked At desk"); setSelected(new Set()); }}>Mark At desk</button>
                    <button className="adm-btn xs" disabled={busy} onClick={async () => { await act({ action: "bulk-reports", reportIds: [...selected], op: "Returned" }, "Marked Returned"); setSelected(new Set()); }}>Mark Returned</button>
                    <button className="adm-btn danger xs" disabled={busy} onClick={async () => { await act({ action: "bulk-reports", reportIds: [...selected], op: "delete" }, "Deleted selected reports"); setSelected(new Set()); }}>Delete selected</button>
                    <button className="adm-btn xs" onClick={() => setSelected(new Set())}>Clear selection</button>
                  </div>
                </div>
              )}

              <div className="adm-scroll">
                <table className="adm-table">
                  <thead>
                    <tr>
                      <th><input type="checkbox" aria-label="Select all" checked={filteredReports.length > 0 && selected.size === filteredReports.length} onChange={(e) => setSelected(e.target.checked ? new Set(filteredReports.map((r) => r.id)) : new Set())} /></th>
                      <th>Case</th><th>Kind</th><th>Title / Clue</th><th>Zone</th><th>Reporter</th><th>Status</th><th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredReports.map((r) => (
                      <tr key={r.id}>
                        <td><input type="checkbox" checked={selected.has(r.id)} onChange={() => toggleSelect(r.id)} aria-label={`Select ${r.caseCode}`} /></td>
                        <td><code>{r.caseCode}</code>{r.owner === "admin-seed" && <div style={{ fontSize: 10.5, color: "#ffbf60", fontWeight: 700 }}>TEST</div>}</td>
                        <td>{r.kind}</td>
                        <td>
                          <b>{r.title}</b>
                          <div style={{ fontSize: 11.5, color: "#9eb3b5" }}>{r.category}{r.hiddenClue ? ` · Clue: ${r.hiddenClue}` : ""}{r.deskLocation ? ` · Desk: ${r.deskLocation}` : ""}</div>
                        </td>
                        <td>{r.place}</td>
                        <td><code>{r.email.split("@")[0]}</code></td>
                        <td>
                          <select className="adm-select sm" value={r.status} disabled={busy} onChange={(e) => void act({ action: "update-report", id: r.id, status: e.target.value }, `${r.caseCode} → ${e.target.value}`)}>
                            <option value="Open">Open</option>
                            <option value="At desk">At desk</option>
                            <option value="Returned">Returned</option>
                            <option value="Archived">Archived</option>
                          </select>
                        </td>
                        <td>
                          <div className="adm-row">
                            <button className="adm-btn xs" onClick={() => setEditing(r)}>Edit</button>
                            <button className="adm-btn danger xs" disabled={busy} onClick={() => setDeleteTarget(r)}>Delete</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredReports.length === 0 && (
                      <tr><td colSpan={8} style={{ color: "#9eb3b5", textAlign: "center", padding: 24 }}>No matching reports.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>

            <section className="adm-card">
              <h2>Claims Override ({data.claims.length})</h2>
              <p className="sub">Manually inspect answers, override claim status, or delete test claims.</p>
              <ul className="adm-list">
                {data.claims.slice(0, 30).map((c) => (
                  <li key={c.id} className="adm-item">
                    <div className="adm-item-meta">
                      <b>{c.status} · {c.claimantEmail}</b>
                      <small>{c.answer.slice(0, 120)}{c.pickupCode ? ` · Code: ${c.pickupCode}` : ""} · Checked: {c.codeChecked ? "Yes" : "No"}</small>
                    </div>
                    <div className="adm-row">
                      <select className="adm-select sm" value={c.status} disabled={busy} onChange={(e) => void act({ action: "update-claim", id: c.id, status: e.target.value }, `Claim → ${e.target.value}`)}>
                        <option value="Pending">Pending</option>
                        <option value="NeedsPhoto">NeedsPhoto</option>
                        <option value="Approved">Approved</option>
                        <option value="Rejected">Rejected</option>
                        <option value="Returned">Returned</option>
                      </select>
                      <button className="adm-btn danger xs" disabled={busy} onClick={() => void act({ action: "delete-claim", id: c.id }, "Claim deleted")}>Delete</button>
                    </div>
                  </li>
                ))}
                {data.claims.length === 0 && <p className="sub">No claims yet.</p>}
              </ul>
            </section>
          </div>
        )}

        {/* ============ CATEGORIES & ZONES ============ */}
        {tab === "taxonomy" && (
          <div className="adm-panel-in">
            <div className="adm-grid">
              <section className="adm-card">
                <h2>Item Categories</h2>
                <p className="sub">Add new item types or edit matching keywords inline. Changes go live immediately.</p>
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  await act({ action: "upsert-category", label: catLabel, id: catId || slugId(catLabel), keywords: catWords }, `Category "${catLabel}" deployed live`);
                  setCatLabel(""); setCatId(""); setCatWords("");
                }} style={{ display: "grid", gap: 10 }}>
                  <div className="adm-two">
                    <label className="adm-field">Category name<input required value={catLabel} onChange={(e) => { setCatLabel(e.target.value); if (!catId) setCatId(slugId(e.target.value)); }} placeholder="Wallet" /></label>
                    <label className="adm-field">ID (slug)<input required value={catId} onChange={(e) => setCatId(slugId(e.target.value))} placeholder="wallet" /></label>
                  </div>
                  <label className="adm-field">Matching keywords (comma-separated)<input value={catWords} onChange={(e) => setCatWords(e.target.value)} placeholder="wallet, purse, money, leather, cardholder" /></label>
                  <button className="adm-btn primary" disabled={busy}>Add & publish category</button>
                </form>

                {editingCat && (
                  <div style={{ padding: 14, borderRadius: 16, background: "rgba(6,16,20,0.78)", border: "1px solid rgba(255,191,96,0.4)", display: "grid", gap: 10 }}>
                    <h3>Edit {editingCat.id}</h3>
                    <label className="adm-field">Label<input value={editingCat.label} onChange={(e) => setEditingCat({ ...editingCat, label: e.target.value })} /></label>
                    <label className="adm-field">Keywords<input value={editingCat.keywords} onChange={(e) => setEditingCat({ ...editingCat, keywords: e.target.value })} /></label>
                    <div className="adm-row">
                      <button className="adm-btn primary xs" disabled={busy} onClick={async () => {
                        await act({ action: "upsert-category", id: editingCat.id, label: editingCat.label, keywords: editingCat.keywords }, "Category updated live");
                        setEditingCat(null);
                      }}>Save live</button>
                      <button className="adm-btn xs" onClick={() => setEditingCat(null)}>Cancel</button>
                    </div>
                  </div>
                )}

                <ul className="adm-list">
                  {config.categories.map((c) => (
                    <li key={c.id} className="adm-item">
                      <div className="adm-item-meta">
                        <b>{c.label} <code style={{ fontSize: 11 }}>{c.id}</code></b>
                        <small>{c.builtin ? "Built-in" : `Custom · ${c.keywords.join(", ") || "no keywords"}`}</small>
                      </div>
                      <div className="adm-row">
                        {!c.builtin && <button className="adm-btn xs" onClick={() => setEditingCat({ id: c.id, label: c.label, keywords: c.keywords.join(", ") })}>Edit</button>}
                        <button className="adm-btn xs" disabled={busy || c.id === "other"} onClick={() => void act({ action: "toggle-category", id: c.id, enabled: !c.enabled }, `${c.label} ${c.enabled ? "disabled" : "enabled"}`)}>
                          {c.enabled ? "Disable" : "Enable"}
                        </button>
                        {!c.builtin && <button className="adm-btn danger xs" disabled={busy} onClick={() => void act({ action: "delete-category", id: c.id }, `Deleted ${c.label}`)}>Delete</button>}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="adm-card">
                <h2>Campus Zones</h2>
                <p className="sub">Add new campus locations for reports, homepage filters, and search matching.</p>
                <form onSubmit={async (e) => {
                  e.preventDefault();
                  await act({ action: "upsert-zone", label: zoneLabel, id: zoneId || slugId(zoneLabel), words: zoneWords, isMain: zoneMain }, `Zone "${zoneLabel}" deployed live`);
                  setZoneLabel(""); setZoneId(""); setZoneWords(""); setZoneMain(false);
                }} style={{ display: "grid", gap: 10 }}>
                  <div className="adm-two">
                    <label className="adm-field">Zone name<input required value={zoneLabel} onChange={(e) => { setZoneLabel(e.target.value); if (!zoneId) setZoneId(slugId(e.target.value)); }} placeholder="Parking Lot" /></label>
                    <label className="adm-field">ID (slug)<input required value={zoneId} onChange={(e) => setZoneId(slugId(e.target.value))} placeholder="parking" /></label>
                  </div>
                  <label className="adm-field">Keywords (comma-separated)<input value={zoneWords} onChange={(e) => setZoneWords(e.target.value)} placeholder="parking, bike, cycle, scooty" /></label>
                  <label className="adm-toggle">
                    <div><b>Pin in main filter bar</b><span>Always show on homepage even when empty</span></div>
                    <input type="checkbox" checked={zoneMain} onChange={(e) => setZoneMain(e.target.checked)} />
                  </label>
                  <button className="adm-btn primary" disabled={busy}>Add & publish zone</button>
                </form>
                <ul className="adm-list">
                  {config.zones.map((z) => (
                    <li key={z.id} className="adm-item">
                      <div className="adm-item-meta">
                        <b>{z.label} <code style={{ fontSize: 11 }}>{z.id}</code></b>
                        <small>{z.builtin ? "Built-in" : `Custom · ${z.words.join(", ") || "no keywords"}`}{z.isMain ? " · Main" : ""}</small>
                      </div>
                      <div className="adm-row">
                        <button className="adm-btn xs" disabled={busy} onClick={() => void act({ action: "toggle-zone", id: z.id, enabled: !z.enabled }, `${z.label} ${z.enabled ? "disabled" : "enabled"}`)}>
                          {z.enabled ? "Disable" : "Enable"}
                        </button>
                        {!z.builtin && <button className="adm-btn danger xs" disabled={busy} onClick={() => void act({ action: "delete-zone", id: z.id }, `Deleted ${z.label}`)}>Delete</button>}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
          </div>
        )}

        {/* ============ MAP STUDIO ============ */}
        {tab === "map" && (
          <div className="adm-panel-in">
            <AdminMapStudio settings={config.settings} zones={config.zones} onSave={saveSettings} busy={busy} onDirtyChange={handleMapDirtyChange} />
          </div>
        )}

        {/* ============ QR STUDIO ============ */}
        {tab === "qr" && (
          <div className="adm-panel-in">
            <section className="adm-card">
              <h2>Create & Test Scannable QR Tags</h2>
              <p className="sub">Generate real scannable QR stickers with standard 4-module quiet zone and copy or open their scan pages.</p>
              <form className="adm-row" onSubmit={async (e) => {
                e.preventDefault();
                await act({ action: "create-tag", label: qrLabel }, `Created QR tag "${qrLabel}"`);
                setQrLabel("");
              }}>
                <input className="adm-input" required maxLength={50} value={qrLabel} onChange={(e) => setQrLabel(e.target.value)} placeholder="e.g. Test Backpack Tag" style={{ flex: 1, minWidth: 220 }} />
                <button className="adm-btn primary" disabled={busy}>Generate QR tag</button>
              </form>
              <div className="adm-qr-grid">
                {data.tags.map((t) => {
                  const link = `${origin}/t/${t.token}`;
                  return (
                    <article key={t.id} className="adm-qr-card">
                      <div className="qr-box"><QrCode value={link} /></div>
                      <b>{t.tagCode} — {t.label}</b>
                      <small style={{ color: "var(--mute)" }}>{t.ownerEmail.split("@")[0]} · {t.active ? "Active" : "Off"}</small>
                      <div className="adm-row" style={{ justifyContent: "center" }}>
                        <button className="adm-btn xs" onClick={() => { void navigator.clipboard?.writeText(link); toast("Copied scan link"); }}>Copy link</button>
                        <a className="adm-btn xs" href={link} target="_blank" rel="noreferrer">Test scan</a>
                        <button className="adm-btn xs" disabled={busy} onClick={() => void act({ action: "toggle-tag", id: t.id, active: !t.active }, "Tag toggled")}>{t.active ? "Off" : "On"}</button>
                        <button className="adm-btn danger xs" disabled={busy} onClick={() => void act({ action: "delete-tag", id: t.id }, "Tag deleted")}>Delete</button>
                      </div>
                    </article>
                  );
                })}
                {data.tags.length === 0 && <p className="sub">No QR tags registered yet. Generate one above to test.</p>}
              </div>
            </section>
          </div>
        )}

        {/* ============ ALL SETTINGS ============ */}
        {tab === "settings" && draft && (() => {
          const sq = settingsQuery.trim().toLowerCase();
          const showSub = (id: SettingsTab) => {
            if (!sq) return settingsTab === id;
            const meta = SETTINGS_TABS.find((t) => t.id === id);
            return Boolean(meta && `${meta.label} ${meta.keywords}`.toLowerCase().includes(sq));
          };
          const anyMatch = SETTINGS_TABS.some((t) => showSub(t.id));
          return (
            <div className="adm-panel-in">
              <div className="adm-savebar">
                <div className="adm-row">
                  <span className={`adm-dot ${settingsDirty ? "warn" : ""}`} />
                  <span style={{ fontSize: 13.5, color: "#dce5e5" }}>
                    {settingsDirty ? "You have unsaved changes — click Save & deploy live." : "All settings match the live site."}
                  </span>
                </div>
                <div className="adm-row">
                  <button className="adm-btn danger" disabled={busy} onClick={() => void act({ action: "reset-settings" }, "All settings reset to defaults")}>Reset defaults</button>
                  <button className="adm-btn primary" disabled={busy || !settingsDirty} onClick={() => void saveFullDraft()}>
                    {busy ? "Deploying…" : "Save & deploy live"}
                  </button>
                </div>
              </div>

              <div className="adm-subnav-bar">
                <div className="adm-subtabs" role="tablist" aria-label="Settings groups">
                  {SETTINGS_TABS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      role="tab"
                      aria-selected={!sq && settingsTab === st.id}
                      className={`adm-subtab ${!sq && settingsTab === st.id ? "active" : ""}`}
                      onClick={() => { setSettingsQuery(""); setSettingsTab(st.id); }}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                <input
                  className="adm-input adm-subsearch"
                  type="search"
                  placeholder="Find a setting (banner, footer, torch…)"
                  value={settingsQuery}
                  onChange={(e) => setSettingsQuery(e.target.value)}
                />
              </div>

              {!anyMatch && (
                <section className="adm-card">
                  <p className="sub">No settings matched “{settingsQuery}”. Try <code>theme</code>, <code>banner</code>, <code>copy</code>, <code>section</code>, <code>clip</code>, or <code>ticker</code>.</p>
                </section>
              )}

              {showSub("brand") && (
                <>
                  <section className="adm-card">
                    <div className="adm-card-head">
                      <div>
                        <h2>Website Color Theme</h2>
                        <p className="sub">Switches background, accents, buttons, Maintenance page, and Privacy page live across UnLost.</p>
                      </div>
                    </div>
                    <div className="adm-theme-grid" role="radiogroup" aria-label="Website color theme">
                      {SITE_THEMES.map((t) => {
                        const selected = draft.theme === t.id;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            className={`adm-theme-card ${selected ? "active" : ""}`}
                            onClick={() => setDraft({ ...draft, theme: t.id })}
                          >
                            <div
                              className="adm-theme-swatch"
                              style={{
                                background: `radial-gradient(50% 60% at 90% 95%, ${t.glowHot}, transparent 68%), radial-gradient(80% 90% at 72% 40%, ${t.mid} 0%, ${t.deep} 44%, ${t.ink} 100%)`,
                              }}
                            >
                              <div className="adm-theme-dots">
                                <i style={{ background: t.ink }} />
                                <i style={{ background: t.mid }} />
                                <i style={{ background: t.hot }} />
                                <i style={{ background: t.bone }} />
                              </div>
                              {selected && <span className="adm-theme-badge">Active</span>}
                            </div>
                            <div className="adm-theme-meta">
                              <b>{t.name}</b>
                              <span>{t.tagline}</span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </section>

                  <section className="adm-card">
                    <h2>Brand Identity & Custom Accent</h2>
                    <div className="adm-two">
                      <label className="adm-field">Site Name<input value={draft.siteName} onChange={(e) => setDraft({ ...draft, siteName: e.target.value })} /></label>
                      <label className="adm-field">Campus Label (footer)<input value={draft.campusLabel} onChange={(e) => setDraft({ ...draft, campusLabel: e.target.value })} /></label>
                    </div>
                    <label className="adm-field">Footer Credit<input value={draft.footerCredit} onChange={(e) => setDraft({ ...draft, footerCredit: e.target.value })} /></label>
                    <div className="adm-row" style={{ alignItems: "flex-end" }}>
                      <label className="adm-field" style={{ flex: 1 }}>
                        Custom Accent Color Override (blank = theme default)
                        <input
                          type="text"
                          placeholder="#ff6a3d"
                          value={draft.accentOverride}
                          onChange={(e) => setDraft({ ...draft, accentOverride: e.target.value })}
                        />
                      </label>
                      <input
                        type="color"
                        aria-label="Pick custom accent color"
                        value={/^#[0-9a-f]{6}$/i.test(draft.accentOverride) ? draft.accentOverride : "#ff6a3d"}
                        onChange={(e) => setDraft({ ...draft, accentOverride: e.target.value })}
                        style={{ width: 48, height: 42, borderRadius: 10, border: "1px solid rgba(239,236,228,0.2)", background: "transparent", cursor: "pointer" }}
                      />
                      {draft.accentOverride && (
                        <button type="button" className="adm-btn" onClick={() => setDraft({ ...draft, accentOverride: "" })}>Use theme accent</button>
                      )}
                    </div>
                  </section>
                </>
              )}

              {showSub("copy") && (
                <div className="adm-grid">
                  <section className="adm-card">
                    <h2>Hero Headline, Search & Buttons</h2>
                    <div className="adm-two">
                      {[0, 1, 2, 3].map((idx) => (
                        <label key={idx} className="adm-field">
                          Hero line {idx + 1} {idx >= 2 ? "(accent)" : "(bone)"}
                          <input
                            value={draft.heroLines[idx]}
                            onChange={(e) => {
                              const next = [...draft.heroLines] as [string, string, string, string];
                              next[idx] = e.target.value;
                              setDraft({ ...draft, heroLines: next });
                            }}
                          />
                        </label>
                      ))}
                    </div>
                    <label className="adm-field">Hero Subtext<textarea rows={3} value={draft.heroSubtext} onChange={(e) => setDraft({ ...draft, heroSubtext: e.target.value })} /></label>
                    <div className="adm-two">
                      <label className="adm-field">Hero Search Placeholder<input value={draft.heroSearchPlaceholder} onChange={(e) => setDraft({ ...draft, heroSearchPlaceholder: e.target.value })} /></label>
                      <label className="adm-field">Cases Search Placeholder<input value={draft.boardSearchPlaceholder} onChange={(e) => setDraft({ ...draft, boardSearchPlaceholder: e.target.value })} /></label>
                      <label className="adm-field">Lost Button Label<input value={draft.lostButtonLabel} onChange={(e) => setDraft({ ...draft, lostButtonLabel: e.target.value })} /></label>
                      <label className="adm-field">Found Button Label<input value={draft.foundButtonLabel} onChange={(e) => setDraft({ ...draft, foundButtonLabel: e.target.value })} /></label>
                    </div>
                  </section>

                  <section className="adm-card">
                    <h2>Section Headings & Empty States</h2>
                    <div className="adm-two">
                      <label className="adm-field">Cases Heading<input value={draft.casesTitle} onChange={(e) => setDraft({ ...draft, casesTitle: e.target.value })} /></label>
                      <label className="adm-field">Empty State Heading<input value={draft.emptyCasesTitle} onChange={(e) => setDraft({ ...draft, emptyCasesTitle: e.target.value })} /></label>
                    </div>
                    <label className="adm-field">Empty State Message<textarea rows={2} value={draft.emptyCasesText} onChange={(e) => setDraft({ ...draft, emptyCasesText: e.target.value })} /></label>
                    <div className="adm-two">
                      <label className="adm-field">Story Heading<input value={draft.storyTitle} onChange={(e) => setDraft({ ...draft, storyTitle: e.target.value })} /></label>
                      <label className="adm-field">Features Heading<input value={draft.featuresTitle} onChange={(e) => setDraft({ ...draft, featuresTitle: e.target.value })} /></label>
                      <label className="adm-field">QR Tags Heading<input value={draft.tagsTitle} onChange={(e) => setDraft({ ...draft, tagsTitle: e.target.value })} /></label>
                      <label className="adm-field">QR Tags Button<input value={draft.tagsCtaLabel} onChange={(e) => setDraft({ ...draft, tagsCtaLabel: e.target.value })} /></label>
                    </div>
                    <label className="adm-field">QR Tags Subtext<textarea rows={2} value={draft.tagsSubtext} onChange={(e) => setDraft({ ...draft, tagsSubtext: e.target.value })} /></label>
                    <label className="adm-field">Footer Big Headline<input value={draft.footerHeadline} onChange={(e) => setDraft({ ...draft, footerHeadline: e.target.value })} /></label>
                  </section>
                </div>
              )}

              {showSub("sections") && (
                <div className="adm-grid">
                  <section className="adm-card">
                    <h2>Announcement Banner & Maintenance</h2>
                    <label className="adm-toggle">
                      <div><b>Announcement Banner</b><span>Show live notice on the main website</span></div>
                      <input type="checkbox" checked={draft.bannerEnabled} onChange={(e) => setDraft({ ...draft, bannerEnabled: e.target.checked })} />
                    </label>
                    <label className="adm-field">Banner Text<input value={draft.bannerText} onChange={(e) => setDraft({ ...draft, bannerText: e.target.value })} placeholder="Exam week: check Academic Block desk daily." /></label>
                    <AnnouncementBanner
                      preview
                      text={draft.bannerText || "Preview: your live announcement appears right here."}
                      tone={draft.bannerTone}
                      placement={draft.bannerPlacement}
                      linkLabel={draft.bannerLinkLabel}
                      linkUrl={draft.bannerLinkUrl || "#"}
                    />
                    <div className="adm-two">
                      <label className="adm-field">Banner Placement
                        <select value={draft.bannerPlacement} onChange={(e) => setDraft({ ...draft, bannerPlacement: e.target.value as AppSettings["bannerPlacement"] })}>
                          <option value="hero">Inside Hero copy</option>
                          <option value="top">Full-width Top Bar</option>
                        </select>
                      </label>
                      <label className="adm-field">Banner Style
                        <select value={draft.bannerTone} onChange={(e) => setDraft({ ...draft, bannerTone: e.target.value as AppSettings["bannerTone"] })}>
                          <option value="accent">Theme Accent</option>
                          <option value="amber">Amber Alert</option>
                          <option value="mint">Mint Info</option>
                          <option value="neutral">Subtle Neutral</option>
                        </select>
                      </label>
                      <label className="adm-field">Link Label (optional)<input value={draft.bannerLinkLabel} onChange={(e) => setDraft({ ...draft, bannerLinkLabel: e.target.value })} placeholder="Open QR tags" /></label>
                      <label className="adm-field">Link URL (optional)<input value={draft.bannerLinkUrl} onChange={(e) => setDraft({ ...draft, bannerLinkUrl: e.target.value })} placeholder="/tags or https://..." /></label>
                    </div>
                    <label className="adm-toggle">
                      <div><b>Maintenance Mode</b><span>Shows full-screen Maintenance page and pauses reports, claims, and QR tags</span></div>
                      <input type="checkbox" checked={draft.maintenanceMode} onChange={(e) => setDraft({ ...draft, maintenanceMode: e.target.checked })} />
                    </label>
                    <label className="adm-field">Maintenance Message<input value={draft.maintenanceMessage} onChange={(e) => setDraft({ ...draft, maintenanceMessage: e.target.value })} /></label>
                  </section>

                  <section className="adm-card">
                    <h2>Homepage Section Visibility</h2>
                    <p className="sub">Show or hide any section on the main page immediately without touching code.</p>
                    <label className="adm-toggle"><div><b>LED Marquee Ticker</b><span>Scrolling highlight bar below hero</span></div><input type="checkbox" checked={draft.showMarquee} onChange={(e) => setDraft({ ...draft, showMarquee: e.target.checked })} /></label>
                    <label className="adm-toggle"><div><b>3D Campus Retrace</b><span>Interactive map & building pills</span></div><input type="checkbox" checked={draft.showRetrace} onChange={(e) => setDraft({ ...draft, showRetrace: e.target.checked })} /></label>
                    <label className="adm-toggle"><div><b>Torch Showcase</b><span>Interactive flashlight reveal section</span></div><input type="checkbox" checked={draft.showTorch} onChange={(e) => setDraft({ ...draft, showTorch: e.target.checked })} /></label>
                    <label className="adm-toggle"><div><b>How It Works Story</b><span>Step-by-step calculator story</span></div><input type="checkbox" checked={draft.showStory} onChange={(e) => setDraft({ ...draft, showStory: e.target.checked })} /></label>
                    <label className="adm-toggle"><div><b>QR Tags Promo</b><span>Light banner promoting printable stickers</span></div><input type="checkbox" checked={draft.showTagsSection} onChange={(e) => setDraft({ ...draft, showTagsSection: e.target.checked })} /></label>
                    <label className="adm-toggle"><div><b>Features List Section</b><span>“What can you do here?” grid</span></div><input type="checkbox" checked={draft.showFeaturesSection} onChange={(e) => setDraft({ ...draft, showFeaturesSection: e.target.checked })} /></label>
                    <label className="adm-toggle"><div><b>Open Features by Default</b><span>Start the features list expanded</span></div><input type="checkbox" checked={draft.featuresOpenDefault} onChange={(e) => setDraft({ ...draft, featuresOpenDefault: e.target.checked })} /></label>
                    <label className="adm-toggle"><div><b>Show ⌘K Shortcut Badge</b><span>Quick-jump key hint inside hero search</span></div><input type="checkbox" checked={draft.showHeroKbd} onChange={(e) => setDraft({ ...draft, showHeroKbd: e.target.checked })} /></label>
                  </section>
                </div>
              )}

              {showSub("rules") && (
                <div className="adm-grid">
                  <section className="adm-card">
                    <h2>Feature Flags & Rate Limits</h2>
                    <label className="adm-toggle">
                      <div><b>Allow New Reports</b><span>Students can post Lost & Found reports</span></div>
                      <input type="checkbox" checked={draft.allowNewReports} onChange={(e) => setDraft({ ...draft, allowNewReports: e.target.checked })} />
                    </label>
                    <label className="adm-toggle">
                      <div><b>Allow Claims</b><span>Students can submit ownership claims</span></div>
                      <input type="checkbox" checked={draft.allowClaims} onChange={(e) => setDraft({ ...draft, allowClaims: e.target.checked })} />
                    </label>
                    <label className="adm-toggle">
                      <div><b>Allow QR Tag Creation</b><span>Students can generate new printable QR tags</span></div>
                      <input type="checkbox" checked={draft.allowQrTags} onChange={(e) => setDraft({ ...draft, allowQrTags: e.target.checked })} />
                    </label>
                    <div className="adm-two">
                      <label className="adm-field">Max claim tries<input type="number" min={1} max={10} value={draft.maxClaimAttempts} onChange={(e) => setDraft({ ...draft, maxClaimAttempts: Number(e.target.value) })} /></label>
                      <label className="adm-field">Reports / hour<input type="number" min={1} max={200} value={draft.rateLimitReportsPerHour} onChange={(e) => setDraft({ ...draft, rateLimitReportsPerHour: Number(e.target.value) })} /></label>
                      <label className="adm-field">Searches / min<input type="number" min={5} max={500} value={draft.rateLimitSearchesPerMin} onChange={(e) => setDraft({ ...draft, rateLimitSearchesPerMin: Number(e.target.value) })} /></label>
                      <label className="adm-field">QR tags / hour<input type="number" min={1} max={200} value={draft.rateLimitQrPerHour} onChange={(e) => setDraft({ ...draft, rateLimitQrPerHour: Number(e.target.value) })} /></label>
                    </div>
                  </section>

                  <section className="adm-card">
                    <h2>CLIP Matching Thresholds</h2>
                    <p className="sub">Tune how strictly on-device photo and text matching scores potential matches. Lower = more matches, higher = stricter precision.</p>
                    <div className="adm-two">
                      <label className="adm-field">Text→Photo min ({draft.matchPhotoThreshold})<input type="number" step={0.005} min={0.05} max={0.5} value={draft.matchPhotoThreshold} onChange={(e) => setDraft({ ...draft, matchPhotoThreshold: Number(e.target.value) })} /></label>
                      <label className="adm-field">Strong alert min ({draft.matchStrongThreshold})<input type="number" step={0.005} min={0.08} max={0.6} value={draft.matchStrongThreshold} onChange={(e) => setDraft({ ...draft, matchStrongThreshold: Number(e.target.value) })} /></label>
                      <label className="adm-field">Photo→Photo min ({draft.matchLookThreshold})<input type="number" step={0.01} min={0.3} max={0.98} value={draft.matchLookThreshold} onChange={(e) => setDraft({ ...draft, matchLookThreshold: Number(e.target.value) })} /></label>
                    </div>
                  </section>
                </div>
              )}

              {showSub("tickers") && (
                <div className="adm-grid">
                  <section className="adm-card">
                    <h2>QR Scan Location Presets</h2>
                    <p className="sub">One preset button per line. Shown on <code>/t/:token</code> when a finder scans a sticker.</p>
                    <label className="adm-field">Presets<textarea rows={7} value={qrPresetsText} onChange={(e) => setQrPresetsText(e.target.value)} /></label>
                  </section>
                  <section className="adm-card">
                    <h2>LED Ticker Phrases</h2>
                    <p className="sub">One pair per line as <code>Lead | Accent</code>. Displayed in the scrolling banner.</p>
                    <label className="adm-field">Ticker lines<textarea rows={7} value={ledText} onChange={(e) => setLedText(e.target.value)} /></label>
                    <div className="adm-ticker-preview" aria-label="Ticker preview">
                      {ledText.split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 4).map((line, i) => {
                        const [a, ...rest] = line.split("|");
                        return <span key={i}>{a?.trim()} <em>{rest.join("|").trim()}</em></span>;
                      })}
                    </div>
                  </section>
                </div>
              )}
            </div>
          );
        })()}

        {/* ============ LIVE PREVIEW ============ */}
        {tab === "preview" && (
          <div className="adm-panel-in">
            <section className="adm-card">
              <div className="adm-between">
                <div className="adm-card-head">
                  <h2>Live Site Preview</h2>
                  <p className="sub">Instant view of your live homepage reflecting every saved setting, hero line, banner, LED ticker, and map tweak.</p>
                </div>
                <div className="adm-row">
                  <button className={`adm-btn xs ${previewMode === "desktop" ? "light" : ""}`} onClick={() => setPreviewMode("desktop")}>Desktop 1280</button>
                  <button className={`adm-btn xs ${previewMode === "mobile" ? "light" : ""}`} onClick={() => setPreviewMode("mobile")}>Mobile 390</button>
                  <button className="adm-btn xs" onClick={() => setPreviewKey((k) => k + 1)}>Reload</button>
                  <a className="adm-btn primary xs" href="/" target="_blank" rel="noreferrer">Open full tab</a>
                </div>
              </div>
              <div className="adm-preview-wrap">
                <iframe
                  key={previewKey}
                  className="adm-preview-frame"
                  title="UnLost Live Preview"
                  src="/"
                  style={{
                    width: previewMode === "mobile" ? 390 : "100%",
                    height: previewMode === "mobile" ? 760 : 680,
                  }}
                />
              </div>
            </section>
          </div>
        )}

        {/* ============ USERS, ALERTS & AUDIT ============ */}
        {tab === "users" && (
          <div className="adm-panel-in">
            <section className="adm-card">
              <h2>Send Test Notification / Push</h2>
              <p className="sub">Deliver an instant in-app alert + Web Push notification to verify delivery.</p>
              <div className="adm-two">
                <label className="adm-field">Recipient
                  <select value={alertTarget} onChange={(e) => setAlertTarget(e.target.value)}>
                    <option value="me">Only me ({data.me})</option>
                    <option value="team">Both admins ({data.admins.join(", ")})</option>
                  </select>
                </label>
                <label className="adm-field">Title<input value={alertTitle} onChange={(e) => setAlertTitle(e.target.value)} /></label>
              </div>
              <label className="adm-field">Message<input value={alertBody} onChange={(e) => setAlertBody(e.target.value)} /></label>
              <div>
                <button className="adm-btn primary" disabled={busy} onClick={() => void act({ action: "send-test-alert", target: alertTarget, title: alertTitle, body: alertBody }, "Alert dispatched live")}>Send test alert</button>
              </div>
            </section>

            <section className="adm-card">
              <div className="adm-card-head">
                <h2>Campus Broadcast Alert</h2>
                <p className="sub">Send a one-time notice (in-app inbox + Web Push) to students with open reports or all signed-in campus users. Limited to 5 broadcasts/hour.</p>
              </div>
              <div className="adm-grid-2">
                <label className="adm-field">Audience
                  <select value={bcAudience} onChange={(e) => { setBcAudience(e.target.value === "all-users" ? "all-users" : "open-reports"); setBcArmed(false); }}>
                    <option value="open-reports">Students with open reports</option>
                    <option value="all-users">All signed-in users ({data.users.length})</option>
                  </select>
                </label>
                <label className="adm-field">Title<input value={bcTitle} maxLength={80} placeholder="e.g. Lost &amp; Found desk closed Sunday" onChange={(e) => { setBcTitle(e.target.value); setBcArmed(false); }} /></label>
              </div>
              <label className="adm-field">Message<input value={bcBody} maxLength={200} placeholder="Short campus notice sent to selected recipients…" onChange={(e) => { setBcBody(e.target.value); setBcArmed(false); }} /></label>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                <button
                  type="button"
                  className={bcArmed ? "adm-btn danger" : "adm-btn primary"}
                  disabled={busy || !bcTitle.trim() || !bcBody.trim()}
                  onClick={async () => {
                    if (!bcArmed) { setBcArmed(true); return; }
                    setBcArmed(false);
                    setBusy(true);
                    try {
                      const res = await api<{ ok: true; count: number }>("/api/admin", "POST", {
                        action: "broadcast-alert",
                        audience: bcAudience,
                        title: bcTitle.trim(),
                        body: bcBody.trim(),
                        confirm: true,
                      });
                      setBcTitle("");
                      setBcBody("");
                      await load();
                      toast(`Broadcast sent to ${res.count} ${res.count === 1 ? "user" : "users"}`);
                    } catch (e) {
                      toast(messageOf(e));
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  {bcArmed ? `Confirm send to ${bcAudience === "all-users" ? "all users" : "open-report users"}?` : "Send broadcast"}
                </button>
                {bcArmed && !busy && (
                  <button type="button" className="adm-btn" onClick={() => setBcArmed(false)}>Cancel</button>
                )}
              </div>
            </section>

            <section className="adm-card">
              <div className="adm-between">
                <div className="adm-card-head">
                  <h2>Signed-in Users ({data.users.length})</h2>
                  <p className="sub">Accounts with 2+ rejected claims are automatically flagged for review.</p>
                </div>
                {data.users.some((u) => u.flagged) && (
                  <span className="adm-pill off">
                    {data.users.filter((u) => u.flagged).length} flagged
                  </span>
                )}
              </div>
              <div className="adm-scroll">
                <table className="adm-table">
                  <thead>
                    <tr><th>Name</th><th>Email</th><th>Role</th><th>Reports</th><th>Claims / Rejected</th><th>Status</th><th>Web Push</th></tr>
                  </thead>
                  <tbody>
                    {data.users.map((u) => (
                      <tr key={u.email}>
                        <td><b>{u.name}</b></td>
                        <td><code>{u.email}</code></td>
                        <td><span className={`adm-pill ${u.isAdmin ? "on" : ""}`}>{u.isAdmin ? "Admin" : "Student"}</span></td>
                        <td>{u.reports}</td>
                        <td>{u.claims}{(u.rejectedClaims ?? 0) > 0 && <span style={{ color: "#ffbf60", fontWeight: 700 }}> ({u.rejectedClaims} rej)</span>}</td>
                        <td><span className={`adm-pill ${u.flagged ? "off" : "on"}`}>{u.flagged ? "Flagged" : "Clear"}</span></td>
                        <td><span className={`adm-pill ${u.push ? "on" : "off"}`}>{u.push ? "Subscribed" : "Off"}</span></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            <div className="adm-grid">
              <section className="adm-card">
                <h2>Admin Audit Log ({data.audit.length})</h2>
                <ul className="adm-list">
                  {data.audit.slice(0, 25).map((a) => (
                    <li key={a.id} className="adm-item">
                      <div className="adm-item-meta">
                        <b>{a.summary}</b>
                        <small>{a.adminEmail.split("@")[0]} · {a.action} · {ago(a.created)}</small>
                      </div>
                    </li>
                  ))}
                  {data.audit.length === 0 && <p className="sub">No admin actions recorded yet.</p>}
                </ul>
              </section>

              <section className="adm-card">
                <h2>Recent Notifications & Scans</h2>
                <ul className="adm-list">
                  {data.notifications.slice(0, 12).map((n) => (
                    <li key={n.id} className="adm-item">
                      <div className="adm-item-meta">
                        <b>{n.title}</b>
                        <small>{n.email.split("@")[0]} · {n.kind} · {ago(n.created)}</small>
                      </div>
                    </li>
                  ))}
                  {data.qrAlerts.slice(0, 8).map((a) => (
                    <li key={a.id} className="adm-item">
                      <div className="adm-item-meta">
                        <b>QR {a.tagCode}: {a.location}</b>
                        <small>{ago(a.created)}</small>
                      </div>
                    </li>
                  ))}
                  {data.notifications.length === 0 && data.qrAlerts.length === 0 && <p className="sub">No recent events.</p>}
                </ul>
              </section>
            </div>
          </div>
        )}
      </main>

      {/* Modals */}

      {/* Inline Report Editor Modal */}
      {editing && (
        <div className="adm-backdrop" role="dialog" aria-modal="true" aria-label={`Edit ${editing.caseCode}`} onClick={(e) => { if (e.target === e.currentTarget) setEditing(null); }}>
          <div className="adm-modal">
            <h3>Edit {editing.caseCode}</h3>
            <label className="adm-field">Title<input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></label>
            <div className="adm-two">
              <label className="adm-field">Category
                <select value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })}>
                  {config.categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </label>
              <label className="adm-field">Status
                <select value={editing.status} onChange={(e) => setEditing({ ...editing, status: e.target.value })}>
                  <option value="Open">Open</option>
                  <option value="At desk">At desk</option>
                  <option value="Returned">Returned</option>
                  <option value="Archived">Archived</option>
                </select>
              </label>
            </div>
            <label className="adm-field">Place<input value={editing.place} onChange={(e) => setEditing({ ...editing, place: e.target.value })} /></label>
            <label className="adm-field">Details<textarea rows={2} value={editing.details} onChange={(e) => setEditing({ ...editing, details: e.target.value })} /></label>
            <label className="adm-field">Hidden clue (private)<input value={editing.hiddenClue} onChange={(e) => setEditing({ ...editing, hiddenClue: e.target.value })} /></label>
            <label className="adm-field">Pickup desk location<input value={editing.deskLocation} onChange={(e) => setEditing({ ...editing, deskLocation: e.target.value })} /></label>
            <div className="adm-between">
              <button
                type="button"
                className="adm-btn danger"
                disabled={busy}
                onClick={() => {
                  const target = editing;
                  setEditing(null);
                  setDeleteTarget(target);
                }}
              >
                Delete report
              </button>
              <div className="adm-row" style={{ justifyContent: "flex-end" }}>
                <button className="adm-btn" onClick={() => setEditing(null)}>Cancel</button>
                <button className="adm-btn primary" disabled={busy} onClick={async () => {
                  const r = editing;
                  setEditing(null);
                  await act({
                    action: "update-report",
                    id: r.id,
                    title: r.title,
                    category: r.category,
                    status: r.status,
                    place: r.place,
                    details: r.details,
                    hiddenClue: r.hiddenClue,
                    deskLocation: r.deskLocation,
                  }, `${r.caseCode} updated live`);
                }}>Save & deploy live</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Single Report Delete Confirmation Modal */}
      {deleteTarget && (
        <div className="adm-backdrop" role="dialog" aria-modal="true" aria-label={`Delete ${deleteTarget.caseCode}`} onClick={(e) => { if (e.target === e.currentTarget) setDeleteTarget(null); }}>
          <div className="adm-modal">
            <h3>Delete {deleteTarget.caseCode}?</h3>
            <p className="sub">
              Permanently remove <b>{deleteTarget.title}</b> ({deleteTarget.kind} · {deleteTarget.place}) along with its claims, timeline events, notifications, and stored photos.
            </p>
            <div className="adm-row" style={{ justifyContent: "flex-end" }}>
              <button className="adm-btn" onClick={() => setDeleteTarget(null)}>Cancel</button>
              <button
                className="adm-btn danger"
                disabled={busy}
                onClick={async () => {
                  const target = deleteTarget;
                  setDeleteTarget(null);
                  await act({ action: "delete-report", id: target.id }, `Deleted ${target.caseCode}`);
                }}
              >
                Delete permanently
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirm && (
        <div className="adm-backdrop" role="dialog" aria-modal="true" aria-label={confirm.title} onClick={(e) => { if (e.target === e.currentTarget) { setConfirm(null); setConfirmText(""); } }}>
          <div className="adm-modal">
            <h3>{confirm.title}</h3>
            <p>{confirm.body}</p>
            {confirm.scope === "products" && (
              <label className="adm-toggle">
                <div><b>Reset case counter to UL-001</b><span>Next new report starts at UL-001</span></div>
                <input type="checkbox" checked={resetCounterOpt} onChange={(e) => setResetCounterOpt(e.target.checked)} />
              </label>
            )}
            {confirm.scope === "factory" && (
              <label className="adm-toggle">
                <div><b>Also reset settings, categories & zones</b><span>Restores every admin configuration to factory defaults</span></div>
                <input type="checkbox" checked={resetSettingsOpt} onChange={(e) => setResetSettingsOpt(e.target.checked)} />
              </label>
            )}
            {confirm.phrase && (
              <label className="adm-field">
                Type <strong>{confirm.phrase}</strong> to confirm
                <input autoFocus value={confirmText} onChange={(e) => setConfirmText(e.target.value)} placeholder={confirm.phrase} />
              </label>
            )}
            <div className="adm-row" style={{ justifyContent: "flex-end" }}>
              <button className="adm-btn" onClick={() => { setConfirm(null); setConfirmText(""); }}>Cancel</button>
              <button
                className="adm-btn danger"
                disabled={busy || Boolean(confirm.phrase && confirmText.trim().toUpperCase() !== confirm.phrase)}
                onClick={async () => {
                  const spec = confirm;
                  setConfirm(null);
                  setConfirmText("");
                  if (spec.scope === "test-mode") {
                    await act({ action: "reset-test-data", confirm: true }, "Test Mode sandbox reset to empty");
                    return;
                  }
                  await act(
                    {
                      action: "clear-data",
                      scope: spec.scope,
                      confirm: true,
                      resetCounter: spec.scope === "products" ? resetCounterOpt : true,
                      resetSettings: spec.scope === "factory" ? resetSettingsOpt : false,
                    },
                    `Cleared live: ${spec.scope}`
                  );
                }}
              >
                Confirm wipe
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

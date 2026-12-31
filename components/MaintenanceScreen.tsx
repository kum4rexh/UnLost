"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type PointerEvent } from "react";
import { Mark } from "./Icons";
import "./maintenance.css";

const PHASES = [
  "Securing active cases",
  "Tuning 3D campus map",
  "Syncing push & alerts",
  "Verifying handover passes",
];

function clockLabel(date: Date) {
  return date.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false });
}

export function MaintenanceScreen({
  siteName,
  message,
  onRecheck,
}: {
  siteName: string;
  message: string;
  onRecheck: () => Promise<boolean>;
}) {
  const [phaseIdx, setPhaseIdx] = useState(0);
  const [checking, setChecking] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [lastCheck, setLastCheck] = useState(() => clockLabel(new Date()));
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const t = setInterval(() => setPhaseIdx((i) => (i + 1) % PHASES.length), 3200);
    return () => clearInterval(t);
  }, []);

  const checkNow = useCallback(async (manual = false) => {
    if (manual) setChecking(true);
    try {
      const stillDown = await onRecheck();
      const now = clockLabel(new Date());
      setLastCheck(now);
      if (manual) {
        setStatusNote(stillDown ? `Still under maintenance · checked ${now}` : "Back online — loading UnLost…");
      }
    } finally {
      if (manual) setTimeout(() => setChecking(false), 380);
    }
  }, [onRecheck]);

  useEffect(() => {
    const poll = setInterval(() => {
      if (!document.hidden) void checkNow(false);
    }, 15_000);
    const onVisible = () => {
      if (!document.hidden) void checkNow(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [checkNow]);

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const x = (e.clientX / window.innerWidth) * 2 - 1;
    const y = (e.clientY / window.innerHeight) * 2 - 1;
    setOffset({ x, y });
  };

  const ticker = (
    <span>
      <em>TEAM KINETIX</em><i>/</i>ALL CASES SAFE<i>/</i><em>TUNE-UP LIVE</em><i>/</i>BACK SHORTLY<i>/</i><em>ABV-IIITM GWALIOR</em><i>/</i>
    </span>
  );

  return (
    <div
      className="mnt-root"
      role="status"
      aria-live="polite"
      onPointerMove={handlePointerMove}
      onPointerLeave={() => setOffset({ x: 0, y: 0 })}
      style={{ ["--mnt-px" as string]: offset.x.toFixed(3), ["--mnt-py" as string]: offset.y.toFixed(3) }}
    >
      <div className="mnt-aurora" aria-hidden="true" />
      <div className="mnt-grid" aria-hidden="true" />
      <div className="mnt-grain" aria-hidden="true" />
      <div className="mnt-beam" aria-hidden="true" />

      <header className="mnt-hdr">
        <div className="mnt-brand">
          <Mark />
          <strong>{siteName || "UnLost"}</strong>
        </div>
        <div className="mnt-hdr-end">
          <span className="mnt-live-pill">
            <span className="mnt-pulse-dot" aria-hidden="true" />
            Maintenance
          </span>
        </div>
      </header>

      <main className="mnt-stage">
        <section className="mnt-copy">
          <p className="mnt-eyebrow">
            <span className="mnt-pulse-dot" aria-hidden="true" />
            System Tune-Up · ABV-IIITM Gwalior
          </p>

          <h1 className="mnt-title">
            <span><i>BACK IN</i></span>
            <span><i>A MOMENT.</i></span>
          </h1>

          <div className="mnt-console">
            <p className="mnt-msg">
              {message || "UnLost is temporarily in maintenance mode. Check back shortly."}
            </p>

            <div className="mnt-progress-head">
              <span className="mnt-phase">{PHASES[phaseIdx]}</span>
              <span>HTTP 503</span>
            </div>
            <div className="mnt-rail" aria-hidden="true"><span /></div>

            <div className="mnt-metrics">
              <div className="mnt-metric">
                <small>Cases</small>
                <b><i aria-hidden="true" />Safe</b>
              </div>
              <div className="mnt-metric teal">
                <small>Database</small>
                <b><i aria-hidden="true" />Online</b>
              </div>
              <div className="mnt-metric hot">
                <small>Auto-Sync</small>
                <b><i aria-hidden="true" />Every 15s</b>
              </div>
            </div>
          </div>

          <div className="mnt-actions">
            <button type="button" className="mnt-btn-primary" disabled={checking} onClick={() => void checkNow(true)}>
              <svg className={`mnt-spin ${checking ? "active" : ""}`} viewBox="0 0 20 20" aria-hidden="true">
                <path d="M16.5 10a6.5 6.5 0 1 1-1.9-4.6M16.5 4v3.8h-3.8" />
              </svg>
              {checking ? "Checking…" : "Check live status"}
            </button>
            <Link href="/privacy" className="mnt-btn-ghost">Privacy policy</Link>
          </div>

          <p className="mnt-checked">
            {statusNote || `Last checked ${lastCheck} · Auto-resumes the instant maintenance ends`}
          </p>
        </section>

        <div className="mnt-radar-wrap" aria-hidden="true">
          <div className="mnt-radar">
            <div className="mnt-ring r1" />
            <div className="mnt-ring r2" />
            <div className="mnt-ring r3" />
            <div className="mnt-crosshair" />
            <div className="mnt-sweep" />
            <div className="mnt-sonar" />
            <div className="mnt-sonar s2" />
            <div className="mnt-core">
              <Mark />
            </div>
          </div>
        </div>
      </main>

      <div className="mnt-ticker" aria-hidden="true">
        <div className="mnt-ticker-track">
          {ticker}
          {ticker}
          {ticker}
          {ticker}
        </div>
      </div>
    </div>
  );
}

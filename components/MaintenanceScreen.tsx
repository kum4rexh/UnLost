"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type PointerEvent } from "react";
import "./maintenance.css";

function clockLabel(date: Date) {
  return date.toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

function OrbitMark() {
  return (
    <svg className="mark" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      <path d="M10 11Q10 8 13 8h9Q25 8 25 11v22c0 7 3.2 11 7 11s7-4 7-11V11q0-3 3-3h9q3 0 3 3v22.5C54 47.4 44.6 56 32 56S10 47.4 10 33.5Z" />
      <g transform="translate(32 23.5) rotate(22)">
        <polygon points="0,-15.5 -4.2,0 0,0" className="mnt-needle-hi" />
        <polygon points="0,-15.5 4.2,0 0,0" className="mnt-needle-hot" />
        <polygon points="0,15.5 -4.2,0 0,0" className="mnt-needle-hot" />
        <polygon points="0,15.5 4.2,0 0,0" className="mnt-needle-deep" />
        <circle cx="0" cy="0" r="2.3" className="mnt-needle-pin" stroke="currentColor" strokeWidth="1" />
      </g>
    </svg>
  );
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
  const label = siteName || "UnLost";
  const [checking, setChecking] = useState(false);
  const [statusNote, setStatusNote] = useState("");
  const [statusOk, setStatusOk] = useState(false);
  const [lastCheck, setLastCheck] = useState(() => clockLabel(new Date()));
  const [offset, setOffset] = useState({ x: 0, y: 0 });

  const checkNow = useCallback(async (manual = false) => {
    if (manual) setChecking(true);
    try {
      const stillDown = await onRecheck();
      const now = clockLabel(new Date());
      setLastCheck(now);
      if (manual) {
        setStatusOk(!stillDown);
        setStatusNote(stillDown ? `Still under maintenance · checked ${now}` : `Back online — loading ${label}…`);
      }
    } finally {
      if (manual) setTimeout(() => setChecking(false), 380);
    }
  }, [label, onRecheck]);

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
      <em>{label}</em><i>/</i>TEMPORARILY UNAVAILABLE<i>/</i><em>BACK SHORTLY</em><i>/</i>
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

      <header className="mnt-hdr">
        <div className="mnt-brand">
          <OrbitMark />
          <strong>{label}</strong>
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
            {label}
          </p>

          <h1 className="mnt-title">
            <span><i>BACK IN</i></span>
            <span><i>A MOMENT.</i></span>
          </h1>

          <div className="mnt-console">
            <p className="mnt-msg">
              {message || `${label} is temporarily unavailable for maintenance. Check back shortly — everything you reported stays safe.`}
            </p>

            <div className="mnt-metrics">
              <div className="mnt-metric">
                <small>Status</small>
                <b><i aria-hidden="true" />Paused</b>
              </div>
              <div className="mnt-metric">
                <small>Code</small>
                <b className="mnt-code">503</b>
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

          <p className={`mnt-checked ${statusOk ? "is-ok" : ""}`} suppressHydrationWarning>
            {statusNote || `Last checked ${lastCheck}`}
          </p>
        </section>

        <div className="mnt-radar-wrap" aria-hidden="true">
          <div className="mnt-radar">
            <div className="mnt-ring r1" />
            <div className="mnt-ring r2" />
            <div className="mnt-ring r3" />
            <div className="mnt-sweep" />
            <div className="mnt-sonar" />
            <div className="mnt-sonar s2" />
            <div className="mnt-core">
              <OrbitMark />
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

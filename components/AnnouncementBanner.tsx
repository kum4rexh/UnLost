"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { BannerPlacement, BannerTone } from "../lib/config-shared";

interface AnnouncementBannerProps {
  text: string;
  tone: BannerTone;
  placement: BannerPlacement;
  linkLabel?: string;
  linkUrl?: string;
  preview?: boolean;
}

const DISMISS_PREFIX = "unlost_banner_dismissed:";
const noopSubscribe = () => () => {};

const TONE_KICKER: Record<BannerTone, string> = {
  accent: "Campus Notice",
  amber: "Important Alert",
  mint: "Status Update",
  neutral: "Announcement",
};

export function AnnouncementBanner({
  text,
  tone,
  placement,
  linkLabel,
  linkUrl,
  preview = false,
}: AnnouncementBannerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [dismissedLocal, setDismissedLocal] = useState("");
  const trimmed = text.trim();

  const dismissedInSession = useSyncExternalStore(
    noopSubscribe,
    () => {
      if (preview || !trimmed) return false;
      try {
        return sessionStorage.getItem(`${DISMISS_PREFIX}${trimmed}`) === "1";
      } catch {
        return false;
      }
    },
    () => false
  );

  const visible = Boolean(trimmed) && (preview || (!dismissedInSession && dismissedLocal !== trimmed));

  useEffect(() => {
    if (preview) return;
    const root = document.documentElement;
    if (!visible || placement !== "top") {
      root.classList.remove("has-top-banner");
      root.style.removeProperty("--banner-h");
      return;
    }
    const el = ref.current;
    if (!el) return;
    const syncHeight = () => {
      root.style.setProperty("--banner-h", `${Math.ceil(el.getBoundingClientRect().height)}px`);
      root.classList.add("has-top-banner");
    };
    syncHeight();
    const ro = new ResizeObserver(syncHeight);
    ro.observe(el);
    return () => {
      ro.disconnect();
      root.classList.remove("has-top-banner");
      root.style.removeProperty("--banner-h");
    };
  }, [preview, visible, placement, trimmed, linkLabel]);

  if (!visible) return null;

  const dismiss = () => {
    setDismissedLocal(trimmed);
    try {
      sessionStorage.setItem(`${DISMISS_PREFIX}${trimmed}`, "1");
    } catch {
      // ignore storage errors
    }
  };

  const hasLink = Boolean(linkLabel?.trim() && linkUrl?.trim());
  const isExternal = Boolean(linkUrl && /^https?:\/\//i.test(linkUrl));
  const kicker = TONE_KICKER[tone] ?? "Campus Notice";

  return (
    <div
      ref={ref}
      role="status"
      aria-live="polite"
      className={`unlost-banner is-${placement} tone-${tone} ${preview ? "is-preview" : ""}`}
    >
      <div className="unlost-banner-in">
        <div className="unlost-banner-meta">
          <span className="unlost-banner-kicker">{kicker}</span>
          <p className="unlost-banner-text">{trimmed}</p>
        </div>
        <div className="unlost-banner-actions">
          {hasLink && (
            <a
              className="unlost-banner-cta"
              href={linkUrl}
              {...(isExternal ? { target: "_blank", rel: "noreferrer" } : {})}
            >
              <span>{linkLabel}</span>
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </a>
          )}
          {!preview && (
            <button
              type="button"
              className="unlost-banner-x"
              aria-label="Dismiss announcement"
              onClick={dismiss}
            >
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true">
                <path d="M4.5 4.5l7 7M11.5 4.5l-7 7" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

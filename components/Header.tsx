"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useApp } from "./app-context";
import { Icon, Mark } from "./Icons";
import { observeLine } from "./motion";
import { QuickJump } from "./QuickJump";

const LINKS = [
  { href: "/#bests", label: "Cases", icon: "search", tint: "#7fe3df", note: "Everything lost and found right now" },
  { href: "/#story", label: "How it works", icon: "steps", tint: "#ffbf60", note: "From found to handed over, in four steps" },
  { href: "/tags", label: "QR tags", icon: "qr", tint: "#efece4", note: "Print a tag, get an alert when it’s scanned" },
  { href: "/#features", label: "Features", icon: "grid", tint: "#9dbcff", note: "All the things you can do here" },
] as const;
const RETRACE = { href: "/#retrace", label: "Retrace your day", icon: "route", tint: "#ffbf60", note: "See what was found where you went" } as const;
const REPORT = { href: "/?report=1", label: "Report an item", icon: "camera", tint: "#ff4f24", note: "Lost it or found it, takes a minute" } as const;
const DESK = { href: "/desk", label: "My desk", icon: "person", tint: "#64e3ac", note: "Your profile, alerts, claims and codes" } as const;
const JUMPS = [DESK, REPORT, RETRACE, ...LINKS];

export function Header({ onReport, onCase }: { onReport?: () => void; onCase?: (id: string) => void }) {
  const { email, student, ready, unread, config, withUser } = useApp();
  const [open, setOpen] = useState(false);
  const [light, setLight] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const progressRef = useRef<HTMLSpanElement>(null);

  // Ink on bone while a light section sits under the bar
  useEffect(() => {
    let pastTop: boolean | undefined;
    let raf = 0;
    const check = () => {
      const next = window.scrollY > 28;
      if (next !== pastTop) setScrolled(pastTop = next);
      if (progressRef.current) {
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const p = max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0;
        progressRef.current.style.transform = `scaleX(${p.toFixed(4)})`;
      }
    };
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        check();
      });
    };
    const lightSections = new Set<Element>();
    const stop = observeLine([...document.querySelectorAll("[data-light]")], () => 38, (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) lightSections.add(e.target);
        else lightSections.delete(e.target);
      }
      setLight(lightSections.size > 0);
    });
    check();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      if (raf) cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      stop();
    };
  }, []);

  useEffect(() => {
    document.body.classList.toggle("locked", open);
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", key);
    return () => {
      document.body.classList.remove("locked");
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  const report = <><i><Icon name="camera" /></i><b>Report an item</b><span>Lost it or found it, takes a minute</span></>;

  return (
    <div className={open ? "menu-open" : ""}>
      <header className={`hdr ${light && !open ? "" : "dark"} ${scrolled && !open ? "scrolled" : ""}`}>
        <span className="scroll-rail" ref={progressRef} aria-hidden="true" />
        <Link className="brand" href="/"><Mark /><b>{config.settings.siteName || "UnLost"}</b></Link>
        <nav className="links" aria-label="Main">
          {LINKS.map((l) => <Link key={l.href} href={l.href}>{l.label}</Link>)}
        </nav>
        <div className="hdr-end">
          <QuickJump pages={JUMPS} onCase={onCase} onReport={onReport} />
          {email ? (
            <>
            <Link className="hdr-name" href="/desk">{student?.name.split(" ")[0]}</Link>
            <Link className="bell" href="/desk" aria-label={unread ? `My desk, ${unread} new alerts` : "My desk"}>
              <Icon name="bell" />
              {unread > 0 && <b>{unread > 9 ? "9+" : unread}</b>}
            </Link>
            </>
          ) : (
            <button className="hdr-link" disabled={!ready} onClick={() => withUser(() => {})}>Sign in</button>
          )}
          {onReport ? (
            <button className="pill spark small hide-sm" onClick={onReport}>Report an item</button>
          ) : (
            <Link className="pill spark small hide-sm" href="/?report=1">Report an item</Link>
          )}
          <button className="idx" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-controls="menu" aria-label={open ? "Close menu" : "Open menu"}>
            <span className="bars"><i /><i /></span>
          </button>
        </div>
      </header>
      <nav id="menu" aria-label="Menu">
        <ol onClick={() => setOpen(false)}>
          {[...LINKS, DESK].map((l) => (
            <li key={l.href} style={{ "--tint": l.tint } as React.CSSProperties}>
              <Link href={l.href}><i><Icon name={l.icon} /></i><b>{l.label}{l === DESK && unread > 0 && <em>{unread} new</em>}</b><span>{l.note}</span></Link>
            </li>
          ))}
          <li className="hot">{onReport ? <button onClick={onReport}>{report}</button> : <Link href="/?report=1">{report}</Link>}</li>
        </ol>
      </nav>
    </div>
  );
}

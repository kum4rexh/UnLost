"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useApp } from "../../components/app-context";
import { Mark } from "../../components/Icons";
import { usePointerFrame } from "../../components/motion";
import { AdminPanel } from "./AdminPanel";

export default function AdminPage() {
  const { email, student, team, ready, config, withUser, signOut, reloadConfig, toast } = useApp();
  const [scrolled, setScrolled] = useState(false);
  const glow = useRef<HTMLElement>(null);
  const light = usePointerFrame((_el, x, y, bounds) => {
    if (glow.current) glow.current.style.transform = `translate3d(${(x - 0.7) * bounds.width}px, ${(y - 0.4) * bounds.height}px, 0)`;
  });

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const allowed = Boolean(email) && team;
  const displayName = (student?.name || email.split("@")[0] || "").trim();

  return (
    <div className="adm-shell">
      <header className={`adm-hdr ${scrolled ? "scrolled" : ""}`}>
        <Link className="adm-brand" href="/admin">
          <Mark />
          <strong>{config.settings.siteName || "UnLost"} Admin</strong>
        </Link>
        <div className="adm-hdr-end">
          {email && <span className="adm-who">{displayName}</span>}
          <Link className="adm-btn" href="/">Open live site</Link>
          {email && <button className="adm-btn" onClick={() => void signOut()}>Sign out</button>}
        </div>
      </header>

      {!ready ? (
        <div className="adm-gate-wrap" onPointerMove={light.move}>
          <div className="hero-light" aria-hidden="true"><i ref={glow} /></div>
          <div className="adm-gate"><p>Checking admin session…</p></div>
        </div>
      ) : !email ? (
        <div className="adm-gate-wrap" onPointerMove={light.move}>
          <div className="hero-light" aria-hidden="true"><i ref={glow} /></div>
          <section className="adm-gate">
            <span className="adm-badge" style={{ justifySelf: "start" }}>Restricted Access</span>
            <h1>Admin <span>Testing</span> Panel</h1>
            <p>Sign in with an authorized institute account to access the admin testing panel.</p>
            <button className="pill spark" onClick={() => withUser(() => {})}>
              Sign in with Google <span className="ar" />
            </button>
          </section>
        </div>
      ) : !allowed ? (
        <div className="adm-gate-wrap" onPointerMove={light.move}>
          <div className="hero-light" aria-hidden="true"><i ref={glow} /></div>
          <section className="adm-gate">
            <span className="adm-badge" style={{ justifySelf: "start" }}>Access Denied</span>
            <h1>Not <span>authorized</span></h1>
            <p className="adm-denied">
              Signed in as <strong>{email}</strong>, which is not permitted to access this testing panel.
            </p>
            <p>Please sign in with an authorized admin account.</p>
            <div className="adm-row">
              <button className="pill spark small" onClick={() => void signOut()}>Sign out & switch account</button>
              <Link className="pill ghost small" href="/">Back to UnLost</Link>
            </div>
          </section>
        </div>
      ) : (
        <AdminPanel onConfigChanged={() => reloadConfig(true)} toast={toast} displayName={displayName} />
      )}
    </div>
  );
}

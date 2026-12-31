"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Mark } from "../../components/Icons";
import "./privacy.css";

const SECTIONS = [
  { id: "account", num: "01", label: "Google sign-in & account" },
  { id: "visibility", num: "02", label: "What others can see" },
  { id: "matching", num: "03", label: "Matching, tags & alerts" },
  { id: "providers", num: "04", label: "Providers & storage" },
  { id: "retention", num: "05", label: "Retention & your choices" },
] as const;

const CONTACT_EMAIL = "bcs_2026052@iiitm.ac.in";

export function PrivacyView() {
  const [active, setActive] = useState<string>("account");
  const [progress, setProgress] = useState(0);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? Math.min(1, Math.max(0, window.scrollY / max)) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]?.target.id) setActive(visible[0].target.id);
      },
      { rootMargin: "-18% 0px -65% 0px", threshold: 0.01 },
    );
    for (const s of SECTIONS) {
      const el = document.getElementById(s.id);
      if (el) observer.observe(el);
    }

    return () => {
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, []);

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(CONTACT_EMAIL);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore if clipboard blocked
    }
  };

  const ticker = (
    <span>
      <em>NO DATA SALES</em><i>/</i>ON-DEVICE MATCHING<i>/</i><em>HASHED SESSIONS</em><i>/</i>PRIVATE CLUES<i>/</i><em>TEAM KINETIX</em><i>/</i>
    </span>
  );

  return (
    <div className="prv-root">
      <div className="prv-aurora" aria-hidden="true" />
      <div className="prv-grid" aria-hidden="true" />
      <div className="prv-grain" aria-hidden="true" />
      <div className="prv-progress" aria-hidden="true">
        <span style={{ transform: `scaleX(${progress.toFixed(4)})` }} />
      </div>

      <header className="prv-hdr">
        <Link href="/" className="prv-brand">
          <Mark />
          <strong>UnLost</strong>
        </Link>
        <span className="prv-hdr-tag">Privacy &amp; Trust · ABV-IIITM</span>
        <Link href="/" className="prv-back">← Back to UnLost</Link>
      </header>

      <main className="prv-wrap">
        <section className="prv-hero">
          <div>
            <p className="prv-eyebrow">
              <span className="prv-dot" aria-hidden="true" />
              Team Kinetix · Effective 31 December 2026
            </p>
            <h1 className="prv-title">
              <span><i>PRIVACY</i></span>
              <span><i>POLICY.</i></span>
            </h1>
            <p className="prv-lead">
              Team Kinetix runs UnLost to help people at ABV-IIITM Gwalior recover lost belongings.
              Visitors can browse reports. An institute Google account is required to post, claim items and manage tags.
            </p>
            <div className="prv-meta-pills">
              <span className="prv-pill hot">No Ads · No Data Sales</span>
              <span className="prv-pill">@iiitm.ac.in Only</span>
              <span className="prv-pill">30-Day Session</span>
              <span className="prv-pill">On-Device AI</span>
            </div>
          </div>

          <div className="prv-visual" aria-hidden="true">
            <div className="prv-vault">
              <div className="prv-ring r1" />
              <div className="prv-ring r2" />
              <div className="prv-ring r3" />
              <div className="prv-halo" />
              <div className="prv-shield-core">
                <svg viewBox="0 0 24 24">
                  <path d="M12 3 5 6v5.5c0 4.6 3 8.8 7 10 4-1.2 7-5.4 7-10V6l-7-3Z" />
                  <path d="m9.2 12 2 2 3.8-4.2" stroke="#46d69a" />
                </svg>
              </div>
            </div>
          </div>
        </section>

        <section className="prv-stats" aria-label="Privacy summary">
          <div className="prv-stat accent">
            <small>Advertising</small>
            <strong>0</strong>
            <p>We never sell your Google account info or use it for ads.</p>
          </div>
          <div className="prv-stat ok">
            <small>Hidden Clues</small>
            <strong>Private</strong>
            <p>Ownership clues stay hidden from public pages and other students.</p>
          </div>
          <div className="prv-stat">
            <small>Photo Search</small>
            <strong>On-Device</strong>
            <p>Embeddings are computed in your browser before ranking.</p>
          </div>
          <div className="prv-stat">
            <small>Sessions</small>
            <strong>30 Days</strong>
            <p>Stored hashed in cookies. Signing out ends access immediately.</p>
          </div>
        </section>

        <div className="prv-body">
          <aside className="prv-toc" aria-label="Policy sections">
            <p className="prv-toc-head">Contents</p>
            <nav>
              {SECTIONS.map((s) => (
                <a
                  key={s.id}
                  href={`#${s.id}`}
                  className={active === s.id ? "active" : ""}
                  onClick={() => setActive(s.id)}
                >
                  <span>{s.num}</span>
                  {s.label}
                </a>
              ))}
            </nav>
          </aside>

          <div className="prv-sections">
            <article id="account" className="prv-card">
              <div className="prv-card-head">
                <span className="prv-card-num">01 · Identity &amp; Access</span>
              </div>
              <h2>Google sign-in and your account</h2>
              <p>
                Google and Firebase authenticate you. We use your name, verified institute email and account identifier
                to recognise you and manage access. We derive your branch, roll number and year from your institute address.
                A session cookie keeps you signed in for up to 30 days. Signing out ends that session.
              </p>
            </article>

            <article id="visibility" className="prv-card">
              <div className="prv-card-head">
                <span className="prv-card-num">02 · Visibility</span>
              </div>
              <h2>What others can see</h2>
              <p>
                Anyone with access to the site can see report titles, descriptions, front photos, approximate times,
                places, status and case history. Cover personal information in photos and keep contact details and
                identifying clues out of public descriptions. People can copy or share public reports.
              </p>
              <p>
                When you claim an item, the finder can see your student profile, answer and any evidence you submit.
                The finder’s hidden clue stays private. Approved claimants receive pickup information and a one-use code.
                We record decisions and confirmations to manage the handover.
              </p>
              <div className="prv-matrix">
                <div className="prv-tier">
                  <span className="prv-tier-badge">Public</span>
                  <ul>
                    <li>Report title &amp; description</li>
                    <li>Front photo &amp; place</li>
                    <li>Approx. time &amp; status</li>
                    <li>Case history</li>
                  </ul>
                </div>
                <div className="prv-tier ok">
                  <span className="prv-tier-badge">Finder Only</span>
                  <ul>
                    <li>Claimant student profile</li>
                    <li>Ownership answer</li>
                    <li>Submitted evidence</li>
                    <li>Handover decisions</li>
                  </ul>
                </div>
                <div className="prv-tier private">
                  <span className="prv-tier-badge">Private / Approved</span>
                  <ul>
                    <li>Finder’s hidden clue</li>
                    <li>Pickup location details</li>
                    <li>One-use pickup code</li>
                    <li>Session tokens</li>
                  </ul>
                </div>
              </div>
            </article>

            <article id="matching" className="prv-card">
              <div className="prv-card-head">
                <span className="prv-card-num">03 · Discovery &amp; Alerts</span>
              </div>
              <h2>Matching, tags and alerts</h2>
              <p>
                We use descriptions, selected locations, times and numerical representations of images and text to rank
                results and suggest matches. Photo search computes these representations on your device and sends them to
                the server. Report photos and claim evidence are uploaded separately. Retrace uses the stops you choose.
              </p>
              <p>
                We store QR tag labels and identifiers, scan locations selected by finders, scan times, inbox alerts and
                thank-you notes. If you enable notifications, we store your browser’s push subscription. Alerts may appear
                on your lock screen. You can revoke tags in QR tags and turn off notifications in browser settings.
              </p>
            </article>

            <article id="providers" className="prv-card">
              <div className="prv-card-head">
                <span className="prv-card-num">04 · Infrastructure</span>
              </div>
              <h2>Service providers and storage</h2>
              <p>
                Cloudflare hosts the site and stores records and images. Google and Firebase handle sign-in. Browser push
                providers deliver notifications. Matching software and models may load from jsDelivr and Hugging Face.
                These services may receive network information such as your IP address. We also use account or network
                identifiers to limit excessive requests.
              </p>
              <p>
                We use Google account information for authentication, ownership checks and recovery communications.
                We do not sell it or use it for advertising.
              </p>
              <div className="prv-providers">
                <span className="prv-provider">Cloudflare <small>Hosting &amp; D1</small></span>
                <span className="prv-provider">Google &amp; Firebase <small>Institute Auth</small></span>
                <span className="prv-provider">Browser Push <small>Lock-Screen Alerts</small></span>
                <span className="prv-provider">jsDelivr &amp; Hugging Face <small>ML Models</small></span>
              </div>
            </article>

            <article id="retention" className="prv-card">
              <div className="prv-card-head">
                <span className="prv-card-num">05 · Control &amp; Contact</span>
              </div>
              <h2>Retention and your choices</h2>
              <p>
                Closing a case marks it returned. Reports can remain visible until removed. You can remove reports you
                posted from their case pages. Account information, tag history, alerts and related records can remain until
                deleted. Copies shared outside UnLost may persist.
              </p>
              <p>
                For access, corrections, deletion or privacy questions, contact Team Kinetix at{" "}
                <a href={`mailto:${CONTACT_EMAIL}`} style={{ color: "#ff7a55", textDecoration: "underline" }}>{CONTACT_EMAIL}</a>{" "}
                from your institute address. Include a case number if relevant. Please keep passwords and pickup codes out of email.
              </p>
              <div className="prv-contact">
                <div className="prv-contact-info">
                  <small>Privacy Contact · Team Kinetix</small>
                  <strong>{CONTACT_EMAIL}</strong>
                </div>
                <div className="prv-contact-actions">
                  <button type="button" className="prv-btn-ghost" onClick={() => void copyEmail()}>
                    {copied ? "Copied ✓" : "Copy email"}
                  </button>
                  <a href={`mailto:${CONTACT_EMAIL}`} className="prv-btn-primary">
                    Email Team Kinetix →
                  </a>
                </div>
              </div>
            </article>
          </div>
        </div>
      </main>

      <div className="prv-ticker" aria-hidden="true">
        <div className="prv-ticker-track">
          {ticker}
          {ticker}
          {ticker}
          {ticker}
        </div>
      </div>
    </div>
  );
}

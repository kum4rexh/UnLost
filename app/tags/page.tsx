"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "../../components/app-context";
import { Header } from "../../components/Header";
import { QrCode } from "../../components/QrCode";
import type { TagView } from "../../lib/campus";
import { ago, api, apiPath, messageOf, useLoad } from "../../lib/client";
import "../t/[token]/scan.css";

const STARTER_PACK_LABELS = [
  "Keys",
  "Charger",
  "Earbuds",
  "Water bottle",
  "Calculator",
  "ID card",
  "Wallet",
  "Laptop bag",
];

export default function TagsPage() {
  const { email, ready, notes, withUser, toast } = useApp();
  const [tags, setTags] = useState<TagView[] | null>(null);
  const [label, setLabel] = useState("");
  const [packBusy, setPackBusy] = useState(false);
  const [printing, setPrinting] = useState("");
  const newest = notes[0]?.id;

  const load = useCallback(async () => {
    setTags(email ? await api<TagView[]>("/api/qr").catch(() => null) : null);
  }, [email]);
  useLoad(load, newest);

  // Print once the chosen tags are marked, then clear the marks
  useEffect(() => {
    if (!printing) return;
    const done = () => setPrinting("");
    window.addEventListener("afterprint", done, { once: true });
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [printing]);

  const make = (e: React.FormEvent) => {
    e.preventDefault();
    withUser(async () => {
      try {
        await api("/api/qr", "POST", { action: "register", label });
        setLabel("");
        toast("Tag ready to print");
        // Signing in reloads the list itself; this covers people already signed in
        setTags(await api<TagView[]>("/api/qr"));
      } catch (err) {
        toast(messageOf(err));
      }
    });
  };

  const makeStarterPack = () => {
    withUser(async () => {
      setPackBusy(true);
      try {
        const res = await api<{ ok: boolean; created: number; skipped: number }>("/api/qr", "POST", {
          action: "batch-register",
          labels: STARTER_PACK_LABELS,
        });
        setTags(await api<TagView[]>("/api/qr"));
        toast(
          res.created > 0
            ? `${res.created} starter ${res.created === 1 ? "tag" : "tags"} added — click Print all active tags for an A4 sheet.`
            : "All 8 starter tags are already active."
        );
      } catch (err) {
        toast(messageOf(err));
      } finally {
        setPackBusy(false);
      }
    });
  };

  const linkFor = (t: TagView) => `${window.location.origin}/t/${t.token}`;

  return (
    <>
      <Header />
      <main className="page shell">
        <h1 className="big">QR tags</h1>
        <p className="page-sub">Print one, stick it on, forget about it. If someone finds it they scan, send a quick note, and you hear about it.</p>
        <form className="inline make" onSubmit={make}>
          <label className="field">What’s it for?<input required maxLength={50} value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Earbud case" /></label>
          <button className="pill spark small" disabled={!ready} aria-busy={!ready}>Make a tag</button>
        </form>
        {ready && !email && <p className="hint">You’ll sign in with your institute Google account first, so alerts reach you.</p>}
        <div className="row" style={{ marginTop: 12, marginBottom: 16 }}>
          <button
            type="button"
            className="pill ghost small"
            disabled={!ready || packBusy}
            onClick={makeStarterPack}
          >
            {packBusy ? "Creating starter pack…" : "Generate 8-tag starter pack (A4)"}
          </button>
          {tags && tags.length > 1 && (
            <button type="button" className="pill light small" onClick={() => setPrinting("all")}>
              Print all active tags
            </button>
          )}
        </div>
        <div className="tag-list">
          {tags?.map((t) => (
            <article key={t.id} className={`tag ${t.active ? "" : "off"}`}>
              <div className={`print-me sticker-card ${printing === "all" ? (t.active ? "go" : "") : printing === t.id ? "go" : ""}`}>
                <QrCode value={linkFor(t)} />
                <b>Found this?</b><span>Scan to tell the owner</span><small>{t.tagCode}</small>
              </div>
              <div className="tag-info">
                <h2>{t.label}</h2>
                <p className="hint">{t.active ? "Active" : "Switched off. Scans don’t reach you."}</p>
                <div className="row">
                  {t.active && <button className="pill light small" onClick={() => setPrinting(t.id)}>Print</button>}
                  <button className="pill ghost small" onClick={async () => {
                    try { await api("/api/qr", "PATCH", { id: t.id, active: !t.active }); await load(); toast(t.active ? "Tag switched off" : "Tag switched on"); } catch (e) { toast(messageOf(e)); }
                  }}>{t.active ? "Switch off" : "Switch on"}</button>
                  <a className="link" href={linkFor(t)} target="_blank" rel="noreferrer">See what finders see</a>
                </div>
                {t.scans.length > 0 && (
                  <ol className="trail">
                    {t.scans.map((s) => (
                      <li key={s.id} className="tag-scan-item">
                        <div className="tag-scan-row">
                          <span>{s.location}</span>
                          <time>{ago(s.created)}</time>
                        </div>
                        {(s.zone || s.contact) && (
                          <div className="tag-scan-meta">
                            {s.zone && <span className="tag-scan-pill">{s.zone}</span>}
                            {s.contact && <span className="tag-scan-pill">Contact: {s.contact}</span>}
                          </div>
                        )}
                        {s.hasPhoto && (
                          <Image
                            unoptimized
                            width={140}
                            height={140}
                            className="tag-scan-photo"
                            src={apiPath(`/api/qr?alertPhoto=${encodeURIComponent(s.id)}`)}
                            alt="Photo sent by the finder"
                          />
                        )}
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </article>
          ))}
        </div>
      </main>
    </>
  );
}

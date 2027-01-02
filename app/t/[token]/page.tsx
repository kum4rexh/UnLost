"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import { useApp } from "../../../components/app-context";
import { api, messageOf, toCanvas } from "../../../lib/client";
import "./scan.css";

interface TagMeta {
  label: string;
  tagCode: string;
  active: boolean;
}

interface SentReceipt {
  message: string;
  zone: string;
  hasContact: boolean;
  hasPhoto: boolean;
  time: string;
}

function ScanMark() {
  return (
    <svg className="mark" viewBox="0 0 64 64" fill="currentColor" aria-hidden="true">
      <path d="M10 11Q10 8 13 8h9Q25 8 25 11v22c0 7 3.2 11 7 11s7-4 7-11V11q0-3 3-3h9q3 0 3 3v22.5C54 47.4 44.6 56 32 56S10 47.4 10 33.5Z" />
      <g transform="translate(32 23.5) rotate(22)">
        <polygon points="0,-15.5 -4.2,0 0,0" className="scan-needle-hi" />
        <polygon points="0,-15.5 4.2,0 0,0" className="scan-needle-hot" />
        <polygon points="0,15.5 -4.2,0 0,0" className="scan-needle-hot" />
        <polygon points="0,15.5 4.2,0 0,0" className="scan-needle-deep" />
        <circle cx="0" cy="0" r="2.3" className="scan-needle-pin" stroke="currentColor" strokeWidth="1" />
      </g>
    </svg>
  );
}

function LockIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M5 9.5h10v7H5zM7 9.5V7a3 3 0 0 1 6 0v2.5" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </svg>
  );
}

function AlertIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M10 6.5v4.2M10 13.8h.01M8.6 3.5 2.2 14.8A1.5 1.5 0 0 0 3.5 17h13a1.5 1.5 0 0 0 1.3-2.2L11.4 3.5a1.6 1.6 0 0 0-2.8 0Z" />
    </svg>
  );
}

function CameraIcon() {
  return (
    <svg viewBox="0 0 20 20" aria-hidden="true">
      <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h2L8 4h4l1.5 2h2A1.5 1.5 0 0 1 17 7.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 14.5ZM10 13.5a2.75 2.75 0 1 0 0-5.5 2.75 2.75 0 0 0 0 5.5Z" />
    </svg>
  );
}

/** Public QR sticker scan screen: custom message + optional zone, contact, and photo. Zero owner info exposed. */
export default function ScanPage() {
  const { token } = useParams<{ token: string }>();
  const { config } = useApp();
  const zones = useMemo(
    () => config.zones.filter((z) => z.enabled).map((z) => z.label),
    [config.zones]
  );

  const [tag, setTag] = useState<TagMeta | null>(null);
  const [loadError, setLoadError] = useState("");
  const [error, setError] = useState("");
  const [cooldown, setCooldown] = useState(false);

  const [message, setMessage] = useState("");
  const [zone, setZone] = useState("");
  const [contact, setContact] = useState("");
  const [photo, setPhoto] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [receipt, setReceipt] = useState<SentReceipt | null>(null);

  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<TagMeta>(`/api/qr?token=${encodeURIComponent(token)}`).then(setTag, (e) => {
      setLoadError(messageOf(e));
    });
  }, [token]);

  const handlePhotoPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setPhotoBusy(true);
    try {
      const canvas = await toCanvas(file, 720);
      let quality = 0.78;
      let dataUrl = canvas.toDataURL("image/jpeg", quality);
      while (dataUrl.length > 560_000 && quality > 0.4) {
        quality -= 0.12;
        dataUrl = canvas.toDataURL("image/jpeg", quality);
      }
      if (dataUrl.length > 590_000) {
        throw new Error("That photo is too large. Try a simpler shot.");
      }
      setPhoto(dataUrl);
    } catch (err) {
      setError(messageOf(err));
    } finally {
      setPhotoBusy(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = message.trim();
    if (cleaned.length < 3 || sending || photoBusy) return;
    setError("");
    setSending(true);
    try {
      await api("/api/qr", "POST", {
        action: "alert",
        token,
        location: cleaned,
        zone,
        contact: contact.trim(),
        photo,
      });
      setReceipt({
        message: cleaned,
        zone,
        hasContact: Boolean(contact.trim()),
        hasPhoto: Boolean(photo),
        time: new Date().toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }),
      });
    } catch (err) {
      const msg = messageOf(err);
      if (/moment ago|on it/i.test(msg)) {
        setCooldown(true);
      } else {
        setError(msg);
      }
    } finally {
      setSending(false);
    }
  };

  const badge = receipt
    ? `TAG // ${tag?.tagCode || "SENT"}`
    : cooldown
      ? "WAIT 60S"
      : tag && !tag.active
        ? "TAG OFF"
        : tag
          ? `TAG // ${tag.tagCode}`
          : "QR TAG";

  return (
    <div className="scan-page">
      <div className="scan-bg" aria-hidden="true" />
      <div className="scan-grid" aria-hidden="true" />
      <div className="scan-grain" aria-hidden="true" />

      <header className="scan-hdr">
        <Link className="scan-brand" href="/">
          <ScanMark />
          <strong>{config.settings.siteName || "UnLost"}</strong>
        </Link>
        <span className="scan-badge">{badge}</span>
      </header>

      <main className="scan-main">
        {receipt ? (
          <div className="scan-wrap is-center">
            <div className="scan-orb" aria-hidden="true"><CheckIcon /></div>
            <h1 className="scan-title">THANK <span>YOU.</span></h1>
            <p className="scan-sub">
              The owner just received your alert privately. If you can, keep it safe until they pick it up.
            </p>

            <div className="scan-receipt">
              <div className="scan-receipt-head">
                <b>Alert Receipt</b>
                <span>{receipt.time}</span>
              </div>
              <p>“{receipt.message}”</p>
              {(receipt.zone || receipt.hasContact || receipt.hasPhoto) && (
                <div className="scan-tags">
                  {receipt.zone && <span className="scan-chip is-hot">{receipt.zone}</span>}
                  {receipt.hasContact && <span className="scan-chip">Contact shared</span>}
                  {receipt.hasPhoto && <span className="scan-chip">Photo attached</span>}
                </div>
              )}
            </div>

            <div className="scan-actions is-row">
              <Link className="scan-btn-primary" href="/">Open {config.settings.siteName || "UnLost"}</Link>
            </div>
          </div>
        ) : cooldown ? (
          <div className="scan-wrap is-center">
            <div className="scan-orb" aria-hidden="true"><CheckIcon /></div>
            <h1 className="scan-title">ALREADY <span>ALERTED.</span></h1>
            <p className="scan-sub">
              The owner was notified a moment ago. Please give them a minute to check — or try again shortly if you need to add a note.
            </p>
            <div className="scan-actions" style={{ marginTop: 24 }}>
              <button type="button" className="scan-btn-ghost" onClick={() => { setCooldown(false); setError(""); }}>
                Back to message
              </button>
            </div>
          </div>
        ) : tag && !tag.active ? (
          <div className="scan-wrap is-center">
            <div className="scan-orb is-muted" aria-hidden="true"><AlertIcon /></div>
            <h1 className="scan-title">THIS TAG IS <span>SWITCHED OFF.</span></h1>
            <p className="scan-sub">
              The owner paused this QR sticker, so we can’t send a direct alert right now. You can still post the item as found in seconds.
            </p>
            <div className="scan-actions" style={{ marginTop: 24 }}>
              <Link className="scan-btn-primary" href="/?report=1">Report it found</Link>
            </div>
          </div>
        ) : tag ? (
          <div className="scan-wrap">
            <div className="scan-head">
              <p className="scan-eyebrow"><i aria-hidden="true" />Registered QR Tag</p>
              <h1 className="scan-title">
                FOUND SOMEONE’S<br />
                <span>{tag.label.toUpperCase()}.</span>
              </h1>
              <p className="scan-sub">
                Write a quick message to alert the owner right away. No account needed.
              </p>
            </div>

            <form className="scan-card" onSubmit={submit}>
              {zones.length > 0 && (
                <div className="scan-field">
                  <label className="scan-label" htmlFor="scan-zone">
                    Campus area <span className="scan-opt">(optional)</span>
                  </label>
                  <select
                    id="scan-zone"
                    className="scan-select"
                    value={zone}
                    onChange={(e) => setZone(e.target.value)}
                  >
                    <option value="">Choose an area (optional)</option>
                    {zones.map((z) => (
                      <option key={z} value={z}>{z}</option>
                    ))}
                  </select>
                </div>
              )}

              <div className="scan-field">
                <div className="scan-label-row">
                  <label className="scan-label" htmlFor="scan-msg">Your message to the owner</label>
                  <span className="scan-count">{message.length}/240</span>
                </div>
                <textarea
                  id="scan-msg"
                  className="scan-textarea"
                  rows={3}
                  maxLength={240}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Write where you found it or where they can pick it up…"
                />
              </div>

              <div className="scan-field">
                <label className="scan-label" htmlFor="scan-contact">
                  Your contact <span className="scan-opt">(optional — stay anonymous if blank)</span>
                </label>
                <input
                  id="scan-contact"
                  type="text"
                  maxLength={100}
                  className="scan-input"
                  value={contact}
                  onChange={(e) => setContact(e.target.value)}
                  placeholder="Phone, WhatsApp, or hostel room"
                />
              </div>

              <div className="scan-field">
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  hidden
                  onChange={(e) => void handlePhotoPick(e)}
                />
                {photo ? (
                  <div className="scan-photo-preview">
                    <div className="scan-photo-meta">
                      {/* eslint-disable-next-line @next/next/no-img-element -- local JPEG data URL preview */}
                      <img src={photo} alt="Preview of where you left the item" />
                      <span>Photo ready</span>
                    </div>
                    <button type="button" className="scan-photo-remove" onClick={() => setPhoto("")}>
                      Remove
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="scan-photo-btn"
                    disabled={photoBusy}
                    onClick={() => fileRef.current?.click()}
                  >
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                      <CameraIcon />
                      {photoBusy ? "Preparing photo…" : "Add a quick photo of where you left it (optional)"}
                    </span>
                    <strong>Snap</strong>
                  </button>
                )}
              </div>

              {error && <p className="scan-error" role="alert">{error}</p>}

              <button
                type="submit"
                className="scan-btn-primary"
                disabled={sending || photoBusy || message.trim().length < 3}
              >
                {sending ? "Sending alert…" : "Send alert to owner"}
              </button>
            </form>
          </div>
        ) : (
          <div className="scan-wrap is-center">
            {loadError && <div className="scan-orb is-muted" aria-hidden="true"><AlertIcon /></div>}
            <h1 className="scan-title">{loadError ? "TAG NOT FOUND" : "ONE SECOND…"}</h1>
            {loadError && (
              <>
                <p className="scan-sub">{loadError}</p>
                <div className="scan-actions" style={{ marginTop: 24 }}>
                  <Link className="scan-btn-primary" href="/">Open {config.settings.siteName || "UnLost"}</Link>
                </div>
              </>
            )}
          </div>
        )}
      </main>

      <footer className="scan-ftr">
        <p><LockIcon /><span>No sign-in needed · Owner’s details stay private · Yours do too</span></p>
      </footer>
    </div>
  );
}

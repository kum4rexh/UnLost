"use client";

import { useParams } from "next/navigation";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useApp } from "../../../components/app-context";
import { Icon, Mark } from "../../../components/Icons";
import { TAG_PRESETS } from "../../../lib/campus";
import { api, messageOf } from "../../../lib/client";

/** What a finder sees after scanning a sticker. No sign-in, and nothing about the owner. */
export default function ScanPage() {
  const { token } = useParams<{ token: string }>();
  const { config } = useApp();
  const presets = config.settings.qrPresets.length ? config.settings.qrPresets : [...TAG_PRESETS];
  const [tag, setTag] = useState<{ label: string; tagCode: string; active: boolean } | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [sent, setSent] = useState("");

  useEffect(() => {
    api<{ label: string; tagCode: string; active: boolean }>(`/api/qr?token=${encodeURIComponent(token)}`).then(setTag, (e) => setError(messageOf(e)));
  }, [token]);

  const send = async (location: string) => {
    setBusy(location);
    setError("");
    try {
      await api("/api/qr", "POST", { action: "alert", token, location });
      setSent(location);
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  };

  return (
    <main className="scan">
      <Link className="brand" href="/"><Mark /><b>UnLost</b></Link>
      {sent ? (
        <div className="scan-body">
          <span className="tick"><Icon name="check" /></span>
          <h1>Thank you.</h1>
          <p>The owner just got your message: “{sent}”. If you can, leave it somewhere safe nearby.</p>
        </div>
      ) : tag && !tag.active ? (
        <div className="scan-body"><h1>This tag is off</h1><p>The owner has switched it off, so we can’t reach them through it. You can still report the item.</p><Link className="pill spark" href="/?report=1">Report it found</Link></div>
      ) : tag ? (
        <div className="scan-body">
          <h1>You found someone’s {tag.label.toLowerCase()}</h1>
          <p>Where is it? One tap tells the owner. You don’t need an account.</p>
          <div className="presets">
            {presets.map((p) => <button key={p} disabled={Boolean(busy)} onClick={() => void send(p)}>{busy === p ? "Sending…" : p}<span className="ar" /></button>)}
          </div>
          {error && <p className="error" role="alert">{error}</p>}
          <p className="fine"><Icon name="lock" /> We don’t show you their details, or them yours.</p>
        </div>
      ) : (
        <div className="scan-body"><h1>{error ? "Tag not found" : "One second…"}</h1>{error && <p>{error}</p>}</div>
      )}
    </main>
  );
}

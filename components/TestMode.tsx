"use client";

import { usePathname } from "next/navigation";
import { useCallback, useState } from "react";
import { api, messageOf, testActor, useLoad } from "../lib/client";
import { testAccounts } from "../lib/test-accounts";
import { Dialog } from "./Dialog";

function switchAccount(id: string) {
  sessionStorage.setItem("unlost-test", id);
  window.location.replace("/desk");
}

export function exitTest() {
  sessionStorage.removeItem("unlost-test");
  window.location.replace("/admin");
}

export function TestLauncher({ disabled, onSandboxChanged }: { disabled: boolean; onSandboxChanged?: () => void }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [armed, setArmed] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  async function start(id: string) {
    setBusy(id);
    setError("");
    setNotice("");
    try {
      await api("/api/admin/sandbox?resource=start&actor=" + id, "POST", {});
      switchAccount(id);
    } catch (e) {
      setError(messageOf(e));
      setBusy("");
    }
  }
  async function reset() {
    if (!armed) { setArmed(true); setError(""); setNotice(""); return; }
    setBusy("reset");
    setError("");
    setNotice("");
    try {
      await api("/api/admin/sandbox?resource=reset&actor=a", "POST", { confirm: true });
      setArmed(false);
      setNotice("Test mode data reset to empty.");
      onSandboxChanged?.();
    } catch (e) {
      setError(messageOf(e));
    } finally {
      setBusy("");
    }
  }
  return <>
    <button className="adm-btn primary" disabled={disabled} onClick={() => { setOpen(true); setArmed(false); setError(""); setNotice(""); }}>Test mode</button>
    {open && <Dialog title="Test mode" onClose={() => { if (!busy) { setOpen(false); setArmed(false); } }}>
      <section className="test-picker">
        <h2>Test mode</h2>
        <p>Choose a student to start. Report a lost item, then switch students to try “I found it”.</p>
        <div>{testAccounts.map(a => <button key={a.id} disabled={!!busy} onClick={() => void start(a.id)}>
          {busy === a.id ? "Opening…" : a.name} <span aria-hidden="true">↗</span>
        </button>)}</div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <button type="button" className="adm-btn danger xs" disabled={!!busy} onClick={() => void reset()}>
            {busy === "reset" ? "Resetting…" : armed ? "Confirm reset test data?" : "Reset test data"}
          </button>
          {armed && !busy && (
            <button type="button" className="adm-btn xs" onClick={() => setArmed(false)}>Cancel</button>
          )}
        </div>
        <p>Test data stays in a separate workspace shared by admins. Alerts stay in the app. Use fictional details.</p>
        {notice && <p role="status" style={{ color: "#8af0c4" }}>{notice}</p>}
        {error && <p role="alert">{error}</p>}
      </section>
    </Dialog>}
  </>;
}

export function TestBar() {
  const pathname = usePathname() || "/";
  const [actor, setActor] = useState("");
  const [resetting, setResetting] = useState(false);
  useLoad(useCallback(() => setActor(testActor()), []));
  if (!actor || pathname.startsWith("/admin")) return null;
  async function resetInBar() {
    if (!window.confirm("Reset ALL test mode data (reports, claims, QR tags, alerts, stamps)? Live data is never touched.")) return;
    setResetting(true);
    try {
      await api(`/api/admin/sandbox?resource=reset&actor=${encodeURIComponent(actor)}`, "POST", { confirm: true });
      window.location.reload();
    } catch (e) {
      window.alert(messageOf(e));
      setResetting(false);
    }
  }
  return <aside className="test-bar" aria-label="Test mode">
    <strong>Test mode</strong>
    <select aria-label="Switch test account" value={actor} disabled={resetting} onChange={e => switchAccount(e.target.value)}>
      {testAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
    <button disabled={resetting} onClick={() => void resetInBar()}>{resetting ? "Resetting…" : "Reset"}</button>
    <button disabled={resetting} onClick={exitTest}>Exit test</button>
  </aside>;
}

"use client";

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

export function TestLauncher({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function start(id: string) {
    setBusy(id);
    setError("");
    try {
      await api("/api/admin/sandbox?resource=start&actor=" + id, "POST", {});
      switchAccount(id);
    } catch (e) {
      setError(messageOf(e));
      setBusy("");
    }
  }
  return <>
    <button className="adm-btn primary" disabled={disabled} onClick={() => setOpen(true)}>Test mode</button>
    {open && <Dialog title="Test mode" onClose={() => { if (!busy) setOpen(false); }}>
      <section className="test-picker">
        <h2>Test mode</h2>
        <p>Choose a student to start. Report a lost item, then switch students to try “I found it”.</p>
        <div>{testAccounts.map(a => <button key={a.id} disabled={!!busy} onClick={() => void start(a.id)}>
          {busy === a.id ? "Opening…" : a.name} <span aria-hidden="true">↗</span>
        </button>)}</div>
        <p>Test data stays in a separate workspace shared by admins. Alerts stay in the app. Use fictional details.</p>
        {error && <p role="alert">{error}</p>}
      </section>
    </Dialog>}
  </>;
}

export function TestBar() {
  const [actor, setActor] = useState("");
  useLoad(useCallback(() => setActor(testActor()), []));
  if (!actor) return null;
  return <aside className="test-bar" aria-label="Test mode">
    <strong>Test mode</strong>
    <select aria-label="Switch test account" value={actor} onChange={e => switchAccount(e.target.value)}>
      {testAccounts.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
    <button onClick={exitTest}>Exit test</button>
  </aside>;
}

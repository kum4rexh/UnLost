"use client";

import Link from "next/link";
import { useCallback, useState } from "react";
import { useApp } from "../../components/app-context";
import { CaseSheet } from "../../components/CaseSheet";
import { Header } from "../../components/Header";
import { HoloCard } from "../../components/HoloCard";
import { useRouter } from "next/navigation";
import { StampAlbum } from "../../components/Stamps";
import type { CampusItem, StampView } from "../../lib/campus";
import { ago, api, testActor, useLoad } from "../../lib/client";

interface Mine {
  reports: (CampusItem & { waiting: number })[];
  claims: (CampusItem & { claim: string })[];
}

const FIND: Record<string, string> = {
  Pending: "Waiting for the owner", Approved: "Check the owner’s code", Rejected: "Response declined", Returned: "Returned to owner",
};

const CLAIM: Record<string, string> = {
  Pending: "With the finder", NeedsPhoto: "Needs an older photo", Approved: "Ready to collect", AwaitingLocation: "Waiting for pickup point", Rejected: "Not approved", Returned: "Back with you",
};

export default function DeskPage() {
  const { email, team, student, ready, notes, unread, withUser, signOut, reloadNotes, toast } = useApp();
  const router = useRouter();
  const [mine, setMine] = useState<Mine | null>(null);
  const [stamps, setStamps] = useState<StampView[]>([]);
  const [open, setOpen] = useState("");
  const [push, setPush] = useState("");
  const newest = notes[0]?.id;

  const readPermission = useCallback(async () => {
    if (testActor() || !("Notification" in window)) return;
    const permission = Notification.permission;
    if (permission === "granted" && "serviceWorker" in navigator && "PushManager" in window) {
      const registration = await navigator.serviceWorker.getRegistration("/sw.js").catch(() => undefined);
      const subscription = await registration?.pushManager?.getSubscription().catch(() => null);
      if (!subscription) {
        setPush("reconnect");
        return;
      }
    }
    setPush(permission);
  }, []);

  const load = useCallback(async () => {
    if (!email) return;
    const [list, album] = await Promise.all([api<Mine>("/api/items?mine=1").catch(() => null), api<StampView[]>("/api/stamps").catch(() => [])]);
    setMine(list);
    setStamps(album);
  }, [email]);
  useLoad(load, newest);
  useLoad(readPermission, email);

  const read = async (id?: string) => {
    await api("/api/inbox", "PATCH", { id }).catch(() => null);
    await reloadNotes();
  };

  return (
    <>
      <Header />
      <main className="page shell">
        <h1 className="big">My desk</h1>
        {!ready ? null : !email ? (
          <div className="empty"><h3>Sign in to see your desk</h3><p>Your alerts, reports and pickup passes live here.</p><button className="pill spark" onClick={() => withUser(() => {})}>Sign in</button></div>
        ) : (
          <>
            <section className="id-card" aria-label="My profile">
              <span className="id-initials" aria-hidden="true">{(student?.name ?? "").split(" ").map((w) => w[0]).slice(0, 2).join("")}</span>
              <div className="id-who"><h2>{student?.name}</h2><p>{email}</p></div>
              {student?.roll && (
                <dl>
                  <div><dt>Branch</dt><dd>{student.branch}</dd></div>
                  <div><dt>Roll number</dt><dd>{student.roll}</dd></div>
                  <div><dt>Year</dt><dd>{student.year}, joined {student.joined}</dd></div>
                </dl>
              )}
              <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
                {team && <Link className="pill ghost small" href="/admin">Admin panel</Link>}
                <button className="link" onClick={() => void signOut()}>Sign out</button>
              </div>
            </section>
            <div className="desk">
              <section aria-label="Alerts">
                <div className="desk-head"><h2>Alerts</h2>{unread > 0 && <button className="link" onClick={() => void read()}>Mark all read</button>}</div>
                {(push === "default" || push === "reconnect") && (
                  <button className="nudge" onClick={async () => {
                    const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
                    setPush(p);
                    if (p === "granted") {
                      // Register Service Worker & subscribe to Web Push when VAPID keys are enabled
                      try {
                        if ("serviceWorker" in navigator) {
                          const reg = await navigator.serviceWorker.register("/sw.js");
                          const cfg = await api<{ enabled: boolean; publicKey: string }>("/api/push").catch(() => null);
                          if (cfg?.enabled && cfg.publicKey && "pushManager" in reg) {
                            const pad = "=".repeat((4 - (cfg.publicKey.length % 4)) % 4);
                            const key = Uint8Array.from(atob((cfg.publicKey + pad).replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
                            const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
                            await api("/api/push", "POST", sub.toJSON());
                            toast("Background push alerts are on");
                            return;
                          }
                        }
                      } catch {
                        setPush("reconnect");
                      }
                      toast("You’ll be told while UnLost is open");
                    }
                  }}>
                    <b>{push === "reconnect" ? "Reconnect background alerts" : "Turn on pop-up alerts"}</b><span>See matches even when you’re in another tab</span>
                  </button>
                )}
                {notes.length === 0 && <p className="hint">Nothing yet. Matches, claims and tag scans show up here.</p>}
                <ul className="notes">
                  {notes.map((n) => (
                    <li key={n.id}>
                      <button className={n.read ? "" : "new"} onClick={() => { void read(n.id); if (n.reportId) setOpen(n.reportId); else if (n.kind === "tag") router.push("/tags"); else if (n.kind === "stamp") document.getElementById("album")?.scrollIntoView(); }}>
                        <b>{n.title}</b><span>{n.body}</span><time>{ago(n.created)}</time>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
              <div>
                {mine && mine.claims.length > 0 && (
                  <section aria-label="My claims and finds">
                    <h2>Claims and finds</h2>
                    <div className="cases">
                      {mine.claims.map((c) => <div key={c.id}><HoloCard item={c} onClick={() => setOpen(c.id)} /><p className={`under ${c.claim === "Approved" || c.claim === "NeedsPhoto" ? "hot" : ""}`}>{(c.kind === "Lost" ? FIND : CLAIM)[c.claim]}</p></div>)}
                    </div>
                  </section>
                )}
                <section aria-label="My reports">
                  <h2>Reports</h2>
                  {mine && mine.reports.length === 0 && <p className="hint">You haven’t reported anything yet.</p>}
                  <div className="cases">
                    {mine?.reports.map((r) => <div key={r.id}><HoloCard item={r} onClick={() => setOpen(r.id)} />{r.waiting > 0 && <p className="under hot">{r.waiting} {r.waiting === 1 ? "response" : "responses"} to read</p>}</div>)}
                  </div>
                </section>
              </div>
            </div>
            <section id="album" aria-label="Thank-you stamps">
              <h2>Stamps</h2>
              {stamps.length ? <StampAlbum stamps={stamps} /> : <p className="hint">Return something you found, and its owner can send you a thank-you stamp. Only you see them.</p>}
            </section>
          </>
        )}
      </main>
      {open && (
        <CaseSheet
          id={open}
          initialItem={mine?.reports.find((r) => r.id === open) ?? mine?.claims.find((c) => c.id === open)}
          onClose={() => setOpen("")}
          onChanged={() => void load()}
        />
      )}
    </>
  );
}

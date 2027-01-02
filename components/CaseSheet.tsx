"use client";

import Image from "next/image";
import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_CLAIM_ATTEMPTS, type CampusItem, type CaseDetail, type ClaimView } from "../lib/campus";
import { ago, api, apiPath, messageOf, useLoad } from "../lib/client";
import { downloadCasePoster } from "../lib/poster";
import { useApp } from "./app-context";
import { Dialog } from "./Dialog";
import { Icon } from "./Icons";
import { ItemArt } from "./ItemArt";
import { PhotoField } from "./PhotoField";
import { useTear } from "./Tear";

const STATUS: Record<string, string> = {
  Pending: "Waiting for the finder",
  NeedsPhoto: "Older photo needed",
  Approved: "Approved",
  Rejected: "Not approved",
  Returned: "Returned",
};

const CASE_CACHE_TTL_MS = 30_000;
const LIVE_POLL_MS = 4_000;
const caseDetailCache = new Map<string, { detail: CaseDetail; at: number }>();

function detailSignature(d: CaseDetail): string {
  const { item, claims, events } = d;
  const claimSig = claims
    .map((c) => `${c.id}:${c.status}:${c.codeChecked ? 1 : 0}:${c.deskLocation ?? ""}:${c.hasEvidence ? 1 : 0}:${c.thanked ? 1 : 0}:${c.pickupCode ?? ""}`)
    .join("|");
  const eventSig = events.map((e) => `${e.created}:${e.note}`).join("|");
  return `${item.status}|${item.title}|${item.place}|${item.details}|${item.photo}|${d.deskLocation ?? ""}|${d.hiddenClue ?? ""}#${claimSig}#${eventSig}`;
}

function broadcastCaseUpdate(caseId: string) {
  if (typeof BroadcastChannel === "undefined") return;
  try {
    const ch = new BroadcastChannel("unlost-case");
    ch.postMessage({ id: caseId, at: Date.now() });
    ch.close();
  } catch {
    // ignore
  }
}

export function CaseSheet({ id, initialItem, onClose, onChanged }: {
  id: string;
  initialItem?: CampusItem;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { email, notes, config, withUser, toast } = useApp();
  const cacheKey = `${email}|${id}`;
  const cachedEntry = caseDetailCache.get(cacheKey);
  const [data, setData] = useState<CaseDetail | null>(() => {
    if (cachedEntry && Date.now() - cachedEntry.at < CASE_CACHE_TTL_MS) return cachedEntry.detail;
    if (initialItem) {
      return {
        item: initialItem,
        events: [],
        claims: [],
        myLost: [],
      };
    }
    return null;
  });
  const [loadingDetail, setLoadingDetail] = useState<boolean>(() => {
    const hit = caseDetailCache.get(cacheKey);
    return !hit || Date.now() - hit.at >= CASE_CACHE_TTL_MS;
  });
  const [posterBusy, setPosterBusy] = useState(false);
  const [error, setError] = useState("");
  const newest = notes[0]?.id;

  const sigRef = useRef<string>("");
  const loadedOnceRef = useRef<boolean>(false);
  const inFlightRef = useRef<boolean>(false);
  const onChangedRef = useRef(onChanged);
  const toastRef = useRef(toast);

  useEffect(() => {
    onChangedRef.current = onChanged;
    toastRef.current = toast;
  }, [onChanged, toast]);

  useEffect(() => {
    sigRef.current = "";
    loadedOnceRef.current = false;
  }, [id, email]);

  const load = useCallback(async (opts?: { silent?: boolean; announce?: boolean }) => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      const fresh = await api<CaseDetail>(`/api/items?id=${encodeURIComponent(id)}`);
      caseDetailCache.set(`${email}|${id}`, { detail: fresh, at: Date.now() });
      const nextSig = detailSignature(fresh);
      const isFirst = !loadedOnceRef.current;
      const changed = !isFirst && sigRef.current !== "" && nextSig !== sigRef.current;
      sigRef.current = nextSig;
      loadedOnceRef.current = true;
      if (!opts?.silent || changed || isFirst) {
        setData(fresh);
      }
      if (changed && opts?.silent) {
        onChangedRef.current();
        if (opts.announce) toastRef.current("Case updated");
      }
      setError("");
    } catch (e) {
      const msg = messageOf(e);
      if (/not found|removed|404/i.test(msg)) {
        caseDetailCache.delete(`${email}|${id}`);
        onChangedRef.current();
      }
      if (!opts?.silent) setError(msg);
    } finally {
      inFlightRef.current = false;
      setLoadingDetail(false);
    }
  }, [id, email]);

  // Reload immediately when the case, viewer, or latest alert changes
  useLoad(load, `${email} ${newest}`);

  // Keep the open case live-synced while visible, plus instant cross-tab updates
  useEffect(() => {
    const silentCheck = (announce = true) => {
      if (!document.hidden) void load({ silent: true, announce });
    };

    const timer = setInterval(() => silentCheck(true), LIVE_POLL_MS);

    const onWake = () => {
      if (!document.hidden) silentCheck(false);
    };
    document.addEventListener("visibilitychange", onWake);
    window.addEventListener("focus", onWake);

    let channel: BroadcastChannel | undefined;
    if (typeof BroadcastChannel !== "undefined") {
      try {
        channel = new BroadcastChannel("unlost-case");
        channel.onmessage = (ev: MessageEvent<{ id?: string }>) => {
          if (ev.data?.id === id) silentCheck(true);
        };
      } catch {
        channel = undefined;
      }
    }

    return () => {
      if (timer) clearInterval(timer);
      document.removeEventListener("visibilitychange", onWake);
      window.removeEventListener("focus", onWake);
      channel?.close();
    };
  }, [id, load]);

  /** Runs one change, reports the result, then refreshes the case. */
  const act = async (url: string, method: string, body: unknown, done?: string) => {
    setError("");
    try {
      const res = await api<{ message?: string } | undefined>(url, method, body);
      caseDetailCache.delete(`${email}|${id}`);
      toast(res?.message ?? done ?? "Saved");
      await load();
      onChanged();
      broadcastCaseUpdate(id);
      return true;
    } catch (e) {
      setError(messageOf(e));
      return false;
    }
  };

  if (!data) {
    return <Dialog title="Case" onClose={onClose}><p className="lead" role="status">{error || "Opening case…"}</p></Dialog>;
  }

  const { item, claims, events } = data;
  const closed = item.status === "Returned";
  const link = `${window.location.origin}/?case=${encodeURIComponent(item.id)}`;
  const shareText = `${item.kind}: ${item.title}, ${item.place}. ${item.kind === "Found" ? "Is it yours?" : "Have you seen it?"} ${link}`;
  const live = claims.find((c) => ["Pending", "NeedsPhoto", "Approved", "Returned"].includes(c.status));

  const statusText = closed ? "Returned to owner" : item.status === "At desk" ? "Held at desk" : "Open on campus board";
  const formattedDate = item.date.split("-").reverse().join("/");

  return (
    <Dialog title={item.title} wide onClose={onClose}>
      <div className="case case-dossier">
        <div className="case-scanline" aria-hidden="true" />
        <div className="case-file-bar">
          <div className="case-file-id">
            <i aria-hidden="true" />
            <span>CASE FILE // <strong className="holo-code">{item.caseCode}</strong></span>
          </div>
          <span className="case-file-class">CLASS: {closed ? "CLOSED" : item.kind.toUpperCase()}</span>
        </div>

        <div className="case-side">
          <div className={`case-polaroid ${closed ? "is-closed" : ""}`}>
            <div className="case-photo">
              <ItemArt title={item.title} category={item.category} photo={item.photo} full />
              <span className="crop tl" aria-hidden="true" />
              <span className="crop tr" aria-hidden="true" />
              <span className="crop bl" aria-hidden="true" />
              <span className="crop br" aria-hidden="true" />
            </div>
            <div className="case-polaroid-cap">
              <span>{item.photo ? "EXH. A — FRONT" : "EXH. A — REF"}</span>
              <span>{config.settings.campusLabel.split(" ")[0] || "CAMPUS"}</span>
            </div>
            {closed && <span className="stamp">Closed</span>}
          </div>
          {!item.photo && <p className="hint">Illustration, not a photo of this item</p>}
        </div>

        <div className="case-main">
          <p className="case-meta">● {statusText}</p>
          <h2 className="sheet-title">{item.title}</h2>
          <div className="case-meta-grid">
            <div>
              <span>Location</span>
              <b><Icon name="pin" /> {item.place}</b>
            </div>
            <div>
              <span>Time log</span>
              <b>{formattedDate} · {item.timeApprox}</b>
            </div>
          </div>
          {item.details && <p className="lead case-details">{item.details}</p>}
          {error && <p className="error" role="alert">{error}</p>}

          {loadingDetail && events.length === 0 ? (
            <p className="hint" role="status">Syncing latest claims &amp; timeline…</p>
          ) : (
            <>
              {item.mine && item.kind === "Found" && <Finder data={data} act={act} />}

              {!item.mine && item.kind === "Found" && !closed && !live && (
                claims.length >= MAX_CLAIM_ATTEMPTS ? (
                  <div className="panel"><h3>No attempts left</h3><p>You’ve used all three tries on this item.</p></div>
                ) : !email ? (
                  <button className="pill spark" onClick={() => withUser(() => {})}>Sign in to claim</button>
                ) : <ClaimForm
                  key={claims.length}
                  lost={data.myLost}
                  declined={claims.some((c) => c.status === "Rejected")}
                  onSend={(answer, lostReportId) => withUser(() => void act("/api/claims", "POST", { reportId: item.id, answer, lostReportId }, "Sent privately to the finder"))}
                />
              )}
              {!item.mine && item.kind === "Found" && live && <MyClaim claim={live} title={item.title} act={act} />}

              {item.kind === "Lost" && (
                item.mine ? <LostResponses data={data} act={act} /> :
                email ? <FindForm key={item.id} data={data} live={live} act={act} /> :
                !closed && <button className="pill spark" onClick={() => withUser(() => {})}>Sign in to report a find</button>
              )}
            </>
          )}

          <div className="case-actions">
            {!closed && (
              <button
                type="button"
                className="pill ghost small"
                disabled={posterBusy}
                onClick={async () => {
                  setPosterBusy(true);
                  try {
                    await downloadCasePoster(item, config.settings.siteName, config.settings.campusLabel, link);
                    toast("Poster downloaded");
                  } catch (err) {
                    toast(messageOf(err));
                  } finally {
                    setPosterBusy(false);
                  }
                }}
              >
                {posterBusy ? "Making poster…" : "Download poster"}
              </button>
            )}
            {!closed && <a className="pill ghost small" href={`https://wa.me/?text=${encodeURIComponent(shareText)}`} target="_blank" rel="noreferrer">Share on WhatsApp</a>}
            {!closed && (
              <button className="pill ghost small" onClick={() => navigator.clipboard.writeText(link).then(() => toast("Link copied"), () => toast(link))}>Copy link</button>
            )}
            {item.mine && !closed && <Remove onRemove={async () => { if (await act(`/api/items?id=${item.id}`, "DELETE", undefined, "Report removed")) onClose(); }} />}
          </div>

          <ol className="trail" aria-label="What’s happened so far">
            {events.map((e, i) => <li key={i}><span>{e.note}</span><time>{ago(e.created)}</time></li>)}
          </ol>
        </div>
      </div>
    </Dialog>
  );
}

type Act = (url: string, method: string, body: unknown, done?: string) => Promise<boolean>;

function Remove({ onRemove }: { onRemove: () => void }) {
  const [sure, setSure] = useState(false);
  return sure
    ? <button className="pill small danger" onClick={onRemove}>Yes, remove it for good</button>
    : <button className="link" onClick={() => setSure(true)}>Remove report</button>;
}

export function PracticeClaim({ onClose }: { onClose: () => void }) {
  const [answer, setAnswer] = useState("");
  return (
    <Dialog title="Practice claim" onClose={onClose}>
      <h2 className="sheet-title">Practice claim</h2>
      <p className="lead">Imagine the black calculator is yours. This example stays on this device.</p>
      {answer ? (
        <div className="panel">
          <h3>What the finder sees</h3>
          <p className="quote">{answer}</p>
          <p>The finder compares this with the hidden detail. They can ask for an older photo before approving pickup.</p>
          <button className="pill spark" onClick={onClose}>Done</button>
        </div>
      ) : <ClaimForm lost={[]} declined={false} practice onSend={setAnswer} />}
    </Dialog>
  );
}

function ClaimForm({ lost, practice, declined, onSend }: {
  lost: CaseDetail["myLost"];
  practice?: boolean;
  declined: boolean;
  onSend: (answer: string, lostReportId: string) => void;
}) {
  const [answer, setAnswer] = useState("");
  const [linked, setLinked] = useState("");
  return (
    <form className="panel form" onSubmit={(e) => { e.preventDefault(); if (answer.trim()) onSend(answer.trim(), linked === "none" ? "" : linked); }}>
      <h3>Is it yours?</h3>
      {declined && <p className="hint">Your last claim wasn’t approved. You can try again with more detail.</p>}
      <label className="field">Describe something the photo doesn’t show
        <textarea required rows={2} maxLength={500} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder="A mark, a sticker, what’s inside…" />
      </label>
      {lost.length > 0 && (
        <label className="field">Your lost report
          <select required value={linked} onChange={(e) => setLinked(e.target.value)}>
            <option value="" disabled>Choose which report to close on pickup</option>
            <option value="none">Not linked</option>
            {lost.map((l) => <option key={l.id} value={l.id}>{l.caseCode}: {l.title}</option>)}
          </select>
        </label>
      )}
      <button className="pill spark" disabled={!answer.trim() || (lost.length > 0 && !linked)}>
        {practice ? "Preview my answer" : "Send to the finder"}
      </button>
      <p className="fine"><Icon name="lock" /> {practice ? "No claim will be sent." : "Only the finder reads your answer."}</p>
    </form>
  );
}

function LostResponses({ data: { item, claims }, act }: { data: CaseDetail; act: Act }) {
  const accepted = claims.find(c => c.status === "Approved" || c.status === "Returned");
  if (accepted) return <MyClaim claim={accepted} title={item.title} act={act} />;
  if (item.status === "Returned") return null;
  const pending = claims.filter(c => c.status === "Pending");
  if (!pending.length) return <p className="hint">We’ll alert you when someone responds or a new report matches.</p>;
  return pending.map(c => (
    <article className="panel form" key={c.id}>
      <h3>Someone found a possible match</h3>
      <p>{c.who}</p>
      <p className="quote">{c.answer}</p>
      <p>Pickup at <strong>{c.deskLocation}</strong></p>
      <div className="case-actions">
        <button className="pill spark small" onClick={() => void act("/api/claims", "PATCH", {id:c.id, action:"approve"})}>Accept and get code</button>
        <button className="pill ghost small" onClick={() => void act("/api/claims", "PATCH", {id:c.id, action:"reject"})}>Not mine</button>
      </div>
    </article>
  ));
}

function FindForm({ data: { item, claims }, live, act }: { data: CaseDetail; live?: ClaimView; act: Act }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  if (item.status === "Returned") return live ? <p>Returned to the owner. Thank you!</p> : null;
  if (live) return (
    <div className="panel form">
      <h3>{live.status === "Pending" ? "Sent privately to the owner" : "Pickup accepted"}</h3>
      <p className="quote">{live.answer}</p>
      <p>Pickup at <strong>{live.deskLocation}</strong></p>
      {live.status === "Pending" ? <p>Wait for the owner to accept before handing it over.</p> :
        live.codeChecked ? <p>Code verified. Hand it over and ask the owner to confirm receipt.</p> :
        <form className="inline" onSubmit={e => {
          e.preventDefault();
          const code = new FormData(e.currentTarget).get("code");
          void act("/api/claims", "PATCH", { id: live.id, action: "check-code", code });
        }}>
          <label className="field">Owner’s pickup code<input name="code" className="code-input" required maxLength={7} autoComplete="off" autoCapitalize="characters" /></label>
          <button className="pill spark small">Check code</button>
        </form>}
    </div>
  );
  if (!open) return <div className="panel">
    {claims.length > 0 && <p>The owner declined your previous response.</p>}
    {claims.length < MAX_CLAIM_ATTEMPTS && <button className="pill spark" onClick={() => setOpen(true)}>I found it <span className="ar" /></button>}
  </div>;
  return (
    <form className="panel form" onSubmit={async e => {
      e.preventDefault();
      const fields = new FormData(e.currentTarget);
      setBusy(true);
      await act("/api/claims", "POST", {
        action: "found", reportId: item.id, answer: fields.get("answer"), pickupPoint: fields.get("pickupPoint"),
      }, "Sent privately to the owner");
      setBusy(false);
    }}>
      <h3>Tell the owner</h3>
      <p>The owner will receive your message, email and pickup point. This won’t create a public listing.</p>
      <label className="field">What did you find?<textarea name="answer" required maxLength={500} placeholder="Describe the item and where you found it" /></label>
      <label className="field">Pickup point<input name="pickupPoint" required maxLength={160} placeholder="Library reception, 3–5 pm" /></label>
      <div className="case-actions">
        <button className="pill spark" disabled={busy}>{busy ? "Sending…" : "Send to owner"}</button>
        <button type="button" className="pill ghost" disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
      </div>
    </form>
  );
}

function MyClaim({ claim, title, act }: { claim: ClaimView; title: string; act: Act }) {
  const [photo, setPhoto] = useState("");
  const [torn, setTorn] = useState(false);
  const confirm = () => act("/api/claims", "PATCH", { id: claim.id, action: "confirm" });
  // Let the stub fall before the case closes, and put it back if closing fails
  const tear = useTear(() => { setTorn(true); setTimeout(() => void confirm().then((ok) => { if (!ok) setTorn(false); }), 900); });
  if (claim.status === "Approved") {
    if (!claim.deskLocation && !claim.codeChecked) {
      return <div className="panel"><h3>Waiting for pickup point</h3><p>We’ll alert you when the finder adds it.</p></div>;
    }
    const pass = (
      <div className="pass">
        <div className="pass-top"><span>Pickup pass</span><span>Works once</span></div>
        <strong>{claim.codeChecked ? "Checked" : claim.pickupCode}</strong>
        <dl><dt>Collect from</dt><dd>{claim.deskLocation || "The finder will add a place soon"}</dd></dl>
        {claim.codeChecked ? (
          <button className="pill dark" disabled={torn} onClick={() => void confirm()}>I’ve got my {title.toLowerCase()} <span className="ar" /></button>
        ) : (
          <p>Show this code to the finder. They check it before handing anything over.</p>
        )}
      </div>
    );
    if (!claim.codeChecked) return pass;
    return <div className={`tear-pass ${torn ? "torn" : ""}`}>{pass}<div className="tix-stub" {...tear} aria-hidden="true"><b>Got<br />it</b><span>Drag to tear</span></div></div>;
  }
  return (
    <div className="panel form">
      <h3>{STATUS[claim.status]}</h3>
      <p className="quote">{claim.answer}</p>
      {claim.status === "Pending" && <p className="hint">We’ll alert you the moment they decide.</p>}
      {claim.status === "Returned" && <p className="hint">Case closed. Your code can’t be used again.</p>}
      {claim.status === "Returned" && (claim.thanked ? <p className="mention yes">You sent the finder a stamp.</p> : <Thank onSend={(note) => act("/api/stamps", "POST", { claimId: claim.id, note })} />)}
      {claim.status === "NeedsPhoto" && (
        <form className="form" onSubmit={(e) => { e.preventDefault(); void act("/api/claims", "PATCH", { id: claim.id, action: "add-photo", photo }); }}>
          <PhotoField label="Add an older photo" hint="Any picture from before you lost it. Only the finder sees it." required onChange={setPhoto} />
          <button className="pill spark" disabled={!photo}>Send photo</button>
        </form>
      )}
    </div>
  );
}

const THANKS = ["You saved my day", "I owe you a chai", "Didn’t think I’d see this again"];

function Thank({ onSend }: { onSend: (note: string) => Promise<boolean> }) {
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form className="form thank" onSubmit={(e) => { e.preventDefault(); setBusy(true); void onSend(note).finally(() => setBusy(false)); }}>
      <label className="field">Send the finder a thank-you stamp
        <input required maxLength={100} value={note} onChange={(e) => setNote(e.target.value)} placeholder="A few words for the back" />
      </label>
      <div className="row">{THANKS.map((t) => <button type="button" key={t} className="chip" onClick={() => setNote(t)}>{t}</button>)}</div>
      <button className="pill spark" disabled={busy}>Send stamp</button>
      <p className="fine"><Icon name="lock" /> Only the finder sees it.</p>
    </form>
  );
}

function Finder({ data, act }: { data: CaseDetail; act: Act }) {
  const { item, claims } = data;
  const [desk, setDesk] = useState(data.deskLocation ?? "");
  const [prevDesk, setPrevDesk] = useState(data.deskLocation ?? "");
  const [code, setCode] = useState("");
  if ((data.deskLocation ?? "") !== prevDesk) {
    setPrevDesk(data.deskLocation ?? "");
    if (desk === prevDesk) setDesk(data.deskLocation ?? "");
  }
  const closed = item.status === "Returned";
  const pickupSaved = Boolean(data.deskLocation?.trim()) && desk.trim() === data.deskLocation;
  const hasPass = claims.some((c) => c.status === "Approved");
  const decide = (c: ClaimView, action: string, extra = {}) => act("/api/claims", "PATCH", { id: c.id, action, ...extra });

  return (
    <>
      <div className="secret"><span><Icon name="lock" /> Your hidden detail</span><strong>{data.hiddenClue}</strong></div>
      {!closed && (
        <form className="inline" onSubmit={(e) => { e.preventDefault(); void act("/api/items", "PATCH", { id: item.id, deskLocation: desk }, "Pickup point updated"); }}>
          <label className="field">Pickup point<input required maxLength={160} value={desk} onChange={(e) => setDesk(e.target.value)} /></label>
          <button className="pill light small">Update</button>
        </form>
      )}
      {!closed && !pickupSaved && <p className="hint">Save a pickup point with Update before approving a claim.</p>}
      <h3 className="claims-head">{claims.length ? `${claims.length} ${claims.length === 1 ? "claim" : "claims"}` : "No claims yet"}</h3>
      {claims.map((c) => (
        <article key={c.id} className="claim">
          <header><b>{c.student?.name || c.who}</b><span>{STATUS[c.status]}, {ago(c.created)}</span></header>
          <p className="who">{[c.student?.branch, c.student?.roll && `Roll no. ${c.student.roll}`, c.student?.year, c.student?.name && c.who].filter(Boolean).join(", ")}</p>
          <p className="quote">{c.answer}</p>
          {["Pending", "NeedsPhoto"].includes(c.status) && (
            <p className={`mention ${c.mentions?.length ? "yes" : ""}`}>
              {c.mentions?.length ? `Mentions ${c.mentions.join(", ")} from your hidden detail` : "Doesn’t use any word from your hidden detail"}
            </p>
          )}
          {c.hasEvidence && <Image unoptimized width={220} height={220} className="evidence" src={apiPath(`/api/claims?evidence=${c.id}`)} alt="Older photo sent by the claimant" />}
          {["Pending", "NeedsPhoto"].includes(c.status) && !closed && (
            <div className="row">
              <button className="pill spark small" disabled={!pickupSaved || hasPass} onClick={() => void decide(c, "approve")}>Approve</button>
              {c.status === "Pending" && !c.hasEvidence && <button className="pill ghost small" onClick={() => void decide(c, "request-photo")}>Ask for older photo</button>}
              <button className="link" onClick={() => void decide(c, "reject")}>Decline</button>
            </div>
          )}
          {c.status === "Approved" && !c.codeChecked && pickupSaved && (
            <form className="inline" onSubmit={(e) => { e.preventDefault(); void decide(c, "check-code", { code }); }}>
              <label className="field">Their pickup code<input className="code-input" required value={code} maxLength={7} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="A1B-234" autoCapitalize="characters" autoComplete="off" /></label>
              <button className="pill spark small">Check code</button>
            </form>
          )}
          {c.status === "Approved" && c.codeChecked && <p className="mention yes">Code checked. Waiting for them to confirm they have it.</p>}
        </article>
      ))}
    </>
  );
}

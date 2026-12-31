"use client";

import { useState } from "react";
import { api, embedPhoto, embedText, messageOf } from "../lib/client";
import { useApp } from "./app-context";
import { Dialog } from "./Dialog";
import { Icon } from "./Icons";
import { PhotoField } from "./PhotoField";

const pad = (n: number) => String(n).padStart(2, "0");

export interface ReportStart { kind: "Lost" | "Found"; category?: string }

/** Waits for CLIP, but never holds a report back: word matching still covers it. */
const orEmpty = (work: Promise<string>) =>
  Promise.race([work.catch(() => ""), new Promise<string>((r) => setTimeout(() => r(""), 45_000))]);

export function ReportForm({ start, onClose, onDone }: {
  start: ReportStart;
  onClose: () => void;
  onDone: (r: { id: string; caseCode: string; matches: number }, kind: "Lost" | "Found") => void;
}) {
  const { config } = useApp();
  const categories = config.categories.filter((c) => c.enabled);
  const zonesList = config.zones.filter((z) => z.enabled);
  const [kind, setKind] = useState(start.kind);
  const [category, setCategory] = useState(start.category ?? categories[0]?.id ?? "calculator");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [zones, setZones] = useState<string[]>([]);
  const [now] = useState(() => new Date());
  const [date, setDate] = useState(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
  const [time, setTime] = useState(`${pad(now.getHours())}:${pad(now.getMinutes())}`);
  const [clue, setClue] = useState("");
  const [desk, setDesk] = useState("");
  const [photo, setPhoto] = useState("");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const found = kind === "Found";

  function switchKind(next: ReportStart["kind"]) {
    if (next === kind || busy) return;
    // PhotoField remounts on a type change. Clear the submission data as well.
    setPhoto("");
    setClue("");
    setDesk("");
    setError("");
    if (next === "Found" && zones.length > 1) setZones([]);
    setKind(next);
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!zones.length) return setError("Pick at least one place.");
    setError("");
    setBusy(photo ? "Reading the photo…" : "Reading your words…");
    try {
      const [textVec, imageVec] = await Promise.all([
        orEmpty(embedText(`${title}. ${details}`)),
        photo ? orEmpty(embedPhoto(photo)) : "",
      ]);
      setBusy("Checking for matches…");
      const [h, m] = time.split(":").map(Number);
      const res = await api<{ id: string; caseCode: string; matches: number }>("/api/items", "POST", {
        kind, category, title, details, zones, date, photo, textVec, imageVec,
        timeApprox: `${pad(h % 12 || 12)}:${pad(m)} ${h < 12 ? "AM" : "PM"}`,
        hiddenClue: clue,
        deskLocation: desk,
      });
      onDone(res, kind);
    } catch (err) {
      setError(messageOf(err));
      setBusy("");
    }
  };

  return (
    <Dialog title="Report an item" onClose={onClose}>
      <h2 className="sheet-title">Report an item</h2>
      <form className="form" onSubmit={submit}>
        <div className="seg full" role="group" aria-label="What happened">
          <button type="button" aria-pressed={found} disabled={Boolean(busy)} onClick={() => switchKind("Found")}>I found it</button>
          <button type="button" aria-pressed={!found} disabled={Boolean(busy)} onClick={() => switchKind("Lost")}>I lost it</button>
        </div>

        <PhotoField
          key={kind}
          label={found ? "Add a front photo" : "Add an old photo, if you have one"}
          hint={found ? "Keep the detail only the owner would know out of the picture." : "No photo is fine. We compare your words with finders’ photos."}
          required={found}
          onChange={setPhoto}
        />

        <label className="field">{found ? "What does it look like?" : "What did you lose?"}
          <input required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={found ? "Black device" : "Scientific calculator"} />
        </label>
        <label className="field">Type
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>

        <fieldset className="field">
          <legend>{found ? "Where was it?" : "Where might it be? Pick every place you went."}</legend>
          <div className="chips">
            {zonesList.map((z) => (
              <button key={z.id} type="button" className="chip" aria-pressed={zones.includes(z.id)}
                onClick={() => setZones((s) => (s.includes(z.id) ? s.filter((x) => x !== z.id) : found ? [z.id] : [...s, z.id]))}>{z.label}</button>
            ))}
          </div>
        </fieldset>

        <div className="two">
          <label className="field">{found ? "Found on" : "Last had it on"}<input type="date" required value={date} max={`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`} onChange={(e) => setDate(e.target.value)} /></label>
          <label className="field">Around<input type="time" required value={time} onChange={(e) => setTime(e.target.value)} /></label>
        </div>

        <label className="field">Anything else? <small>Everyone can read this</small>
          <textarea rows={2} maxLength={600} value={details} onChange={(e) => setDetails(e.target.value)} placeholder={found ? "On a bench near row 3 after the exam" : "Had it in the morning exam, then went to the library"} />
        </label>

        {found && (
          <>
            <div className="secret">
              <label className="field"><span><Icon name="lock" /> Hidden detail</span>
                <input required maxLength={200} value={clue} onChange={(e) => setClue(e.target.value)} placeholder="Moon sticker under the cover" />
              </label>
              <p className="hint">Only you will see this. You’ll compare it with what claimants describe.</p>
            </div>
            <label className="field">Where can the owner collect it? <small>Only the person you approve sees this</small>
              <input maxLength={160} value={desk} onChange={(e) => setDesk(e.target.value)} placeholder="With me, or a desk’s name" />
            </label>
            <p className="hint">You can add the pickup point later, before approving a claim.</p>
          </>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <button className="pill spark" disabled={Boolean(busy)}>{busy || "Post report"}</button>
      </form>
    </Dialog>
  );
}

"use client";

import { photoCategory, titleCategory } from "../lib/detect-category";
import { useEffect, useRef, useState } from "react";
import type { CampusItem } from "../lib/campus";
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

export function ReportForm({ start, onClose, onDone, onOpenCase }: {
  start: ReportStart;
  onClose: () => void;
  onDone: (r: { id: string; caseCode: string; matches: number }, kind: "Lost" | "Found") => void;
  onOpenCase?: (id: string) => void;
}) {
  const { config } = useApp();
  const categories = config.categories.filter((c) => c.enabled);
  const zonesList = config.zones.filter((z) => z.enabled);
  const [kind, setKind] = useState(start.kind);
  const [manual, setManual] = useState(start.category ?? "");
  const [suggestion, setSuggestion] = useState("");
  const [detecting, setDetecting] = useState(false);
  const vector = useRef<Promise<string> | null>(null);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [zones, setZones] = useState<string[]>([]);
  const [now] = useState(() => new Date());
  const [date, setDate] = useState(`${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`);
  const [time, setTime] = useState(`${pad(now.getHours())}:${pad(now.getMinutes())}`);
  const [clue, setClue] = useState("");
  const [desk, setDesk] = useState("");
  const [photo, setPhoto] = useState("");
  const [possibleMatches, setPossibleMatches] = useState<CampusItem[]>([]);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const found = kind === "Found";

  // Smart duplicate check: warn before posting if a matching opposite-kind case is already on the board.
  useEffect(() => {
    const q = title.trim();
    if (q.length < 3) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void api<CampusItem[]>("/api/search", "POST", {
        q,
        kind: found ? "Lost" : "Found",
        zone: "all",
      })
        .then((rows) => {
          if (!cancelled) setPossibleMatches(rows.slice(0, 3));
        })
        .catch(() => {
          if (!cancelled) setPossibleMatches([]);
        });
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [title, found]);

  const category = manual || suggestion || titleCategory(title, categories);
  function updatePhoto(src: string) {
    setPhoto(src);
    setSuggestion("");
    setDetecting(!!src);
    const task = src ? orEmpty(embedPhoto(src)) : null;
    vector.current = task;
    if (!task) return;
    void orEmpty(task.then(encoded => photoCategory(encoded, categories))).then(result => {
      if (vector.current !== task) return;
      setSuggestion(result);
      setDetecting(false);
    });
  }

  function switchKind(next: ReportStart["kind"]) {
    if (next === kind || busy) return;
    // PhotoField remounts on a type change. Clear the submission data as well.
    updatePhoto("");
    setClue("");
    setDesk("");
    setError("");
    if (next === "Found" && zones.length > 1) setZones([]);
    setPossibleMatches([]);
    setKind(next);
  }

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (found && !photo) return setError("Take a photo or choose one from your gallery first.");
    if (!zones.length) return setError("Pick at least one place.");
    setError("");
    setBusy(photo ? "Reading the photo…" : "Reading your words…");
    try {
      const [textVec, imageVec] = await Promise.all([
        orEmpty(embedText(`${title}. ${details}`)),
        vector.current ?? "",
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
          hint={found ? "Use the live camera or pick from your gallery — keep the detail only the owner knows out of the picture." : "No photo is fine. We compare your words with finders’ photos."}
          required={found}
          showDirectCamera={found}
          onChange={updatePhoto}
        />

        <label className="field">{found ? "What does it look like?" : "What did you lose?"}
          <input required maxLength={80} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={found ? "Black device" : "Scientific calculator"} />
        </label>
        <label className="field">Type
          <select required disabled={!!busy} value={category} onChange={(e) => setManual(e.target.value)}>
            <option value="">Choose a category</option>
            {categories.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
        </label>
        {!manual && (photo || category) && <p className="hint" role="status">
          {detecting ? "Checking the photo… You can also choose a type." :
            suggestion ? "Suggested from the photo. Change the type if needed." :
            category ? "Suggested from your description. Change it if needed." :
            "Couldn’t identify this item. Please choose a type."}
        </p>}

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

        {title.trim().length >= 3 && possibleMatches.length > 0 && (
          <div className="dup-check" role="status">
            <b>{found ? "Someone already reported losing this" : "Wait — is one of these already found?"}</b>
            <ul>
              {possibleMatches.map((m) => (
                <li key={m.id}>
                  <div>
                    <code>{m.caseCode}</code> <span>{m.title}</span>
                    <small>{m.place} · {m.timeApprox}</small>
                  </div>
                  {onOpenCase && (
                    <button type="button" className="link" onClick={() => onOpenCase(m.id)}>
                      View case →
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}

        {error && <p className="error" role="alert">{error}</p>}
        <button className="pill spark" disabled={Boolean(busy)}>{busy || "Post report"}</button>
      </form>
    </Dialog>
  );
}

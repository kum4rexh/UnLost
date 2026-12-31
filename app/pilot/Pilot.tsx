"use client";

import { useCallback, useState } from "react";
import { useApp } from "../../components/app-context";
import { Header } from "../../components/Header";
import { RECOVERY } from "../../lib/campus";
import { api, embedText, messageOf, useLoad } from "../../lib/client";

interface PilotCase {
  n: number; route: "tag" | "search"; item: string; query: string; target: string;
  keywordRank: number | null; clipRank: number | null; started: number | null; returned: number | null; outcome: string;
}
interface Pilot {
  team: boolean;
  cases: PilotCase[];
  survey: { total: number; answered: boolean; groups: number; recovery: { label: string; count: number }[] };
}

const OUTCOME: Record<string, string> = { "": "Not started", returned: "Returned", unresolved: "Unresolved", wrong: "Wrong person" };

function average(cases: PilotCase[]) {
  const t = cases.filter((c) => c.started && c.returned).map((c) => c.returned! - c.started!);
  if (!t.length) return "–";
  const min = t.reduce((a, b) => a + b, 0) / t.length / 60_000;
  return min < 90 ? `${Math.max(1, Math.round(min))} min` : `${(min / 60).toFixed(1)} h`;
}

export default function PilotPage() {
  const { email, withUser, toast } = useApp();
  const [data, setData] = useState<Pilot | null>(null);
  const load = useCallback(async () => { setData(await api<Pilot>("/api/pilot").catch(() => null)); }, []);
  useLoad(load, email);

  const post = async (body: unknown, done: string) => {
    try {
      await api("/api/pilot", "POST", body);
      toast(done);
      await load();
    } catch (e) {
      toast(messageOf(e));
    }
  };

  const cases = data?.cases ?? [];
  const tested = cases.filter((c) => c.started && c.route === "search" && c.clipRank !== null && c.keywordRank !== null);
  const top3 = (k: "clipRank" | "keywordRank") => tested.filter((c) => c[k]! > 0 && c[k]! <= 3).length;
  const finished = cases.filter((c) => c.outcome).length;

  return (
    <>
      <Header />
      <main className="page shell">
        <h1 className="big">The pilot</h1>
        <p className="page-sub">Twenty staged returns between Aravali Hostel and the Academic Block. Results appear here as we record them. {finished ? `${finished} of 20 finished.` : "None recorded yet."}</p>

        <section className="results" aria-label="Results">
          <div className="versus">
            <h2>Right item in the top three</h2>
            {([["Photo matching", "clipRank"], ["Keyword search", "keywordRank"]] as const).map(([label, k]) => (
              <div key={k} className={`bar ${k}`}>
                <span>{label}</span>
                <i><b style={{ width: tested.length ? `${(top3(k) / tested.length) * 100}%` : 0 }} /></i>
                <strong>{tested.length ? `${top3(k)} of ${tested.length}` : "–"}</strong>
              </div>
            ))}
          </div>
          <dl className="figures">
            <div><dt>Average return, QR tag</dt><dd>{average(cases.filter((c) => c.route === "tag"))}</dd></div>
            <div><dt>Average return, search</dt><dd>{average(cases.filter((c) => c.route === "search"))}</dd></div>
            <div><dt>Unresolved</dt><dd>{finished ? cases.filter((c) => c.outcome === "unresolved").length : "–"}</dd></div>
            <div><dt>Wrong handovers</dt><dd>{finished ? cases.filter((c) => c.outcome === "wrong").length : "–"}</dd></div>
          </dl>
        </section>

        <section className="pilot-cases" aria-label="Cases">
          <h2>The 20 cases</h2>
          <div className="case-table">
            {cases.map((c) => <CaseRow key={`${c.n}${c.started}${c.outcome}${c.clipRank}`} c={c} team={Boolean(data?.team)} post={post} />)}
          </div>
        </section>

        <section className="survey" aria-label="Survey">
          <div>
            <h2>Lost something this past month?</h2>
            <p>Three quick questions help us learn how often this happens. We don’t store your name with your answer.</p>
            {data && data.survey.total > 0 && (
              <div className="survey-out">
                <p><b>{data.survey.total}</b> {data.survey.total === 1 ? "answer" : "answers"}, <b>{data.survey.groups.toFixed(1)}</b> groups tried on average</p>
                {data.survey.recovery.map((r) => (
                  <div key={r.label} className="bar"><span>{r.label}</span><i><b style={{ width: `${(r.count / data.survey.total) * 100}%` }} /></i><strong>{r.count}</strong></div>
                ))}
              </div>
            )}
          </div>
          <Survey answered={Boolean(data?.survey.answered)} onSend={(b) => withUser(() => void post({ action: "survey", ...b }, "Thanks, that helps"))} />
        </section>
      </main>
    </>
  );
}

function CaseRow({ c, team, post }: { c: PilotCase; team: boolean; post: (b: unknown, done: string) => Promise<void> }) {
  const [item, setItem] = useState(c.item);
  const [query, setQuery] = useState(c.query);
  const [target, setTarget] = useState(c.target);
  const [busy, setBusy] = useState(false);
  const rank = (r: number | null) => (r === null ? "–" : r === 0 ? "not found" : `#${r}`);

  const summary = (
    <>
      <b>{c.n}</b>
      <span className="ct-item">{c.item || (c.route === "tag" ? "Tagged item" : "Untagged item")}</span>
      <span>{c.route === "tag" ? "QR tag" : !c.started || c.clipRank === null ? "Search" : `Photo ${rank(c.clipRank)}, keyword ${rank(c.keywordRank)}`}</span>
      <span className={`ct-out ${c.outcome}`}>{c.started && !c.outcome ? "Under way" : OUTCOME[c.outcome]}</span>
    </>
  );
  if (!team) return <div className="ct-row">{summary}</div>;

  return (
    <details>
      <summary className="ct-row">{summary}</summary>
      <div className="ct-edit">
        <form className="inline" onSubmit={(e) => { e.preventDefault(); void post({ action: "start", n: c.n, item }, "Clock started"); }}>
          <label className="field">Item<input required value={item} onChange={(e) => setItem(e.target.value)} /></label>
          <button className="pill light small">{c.started ? "Restart clock" : "Start clock"}</button>
        </form>
        {c.route === "search" && (
          <form className="inline" onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const textVec = await embedText(query).catch(() => "");
            setBusy(false);
            await post({ action: "rank", n: c.n, started: c.started, query, target, textVec }, textVec ? "Both searches ranked" : "");
          }}>
            <label className="field">What the owner types<input required value={query} onChange={(e) => setQuery(e.target.value)} /></label>
            <label className="field short">Correct case<input required value={target} placeholder="UL-014" onChange={(e) => setTarget(e.target.value.toUpperCase())} /></label>
            <button className="pill light small" disabled={busy || !c.started}>{busy ? "Comparing…" : "Compare searches"}</button>
          </form>
        )}
        <div className="row">
          {(["returned", "unresolved", "wrong"] as const).map((o) => (
            <button key={o} className="chip" disabled={!c.started} aria-pressed={c.outcome === o} onClick={() => void post({ action: "finish", n: c.n, outcome: o }, "Recorded")}>{OUTCOME[o]}</button>
          ))}
          <button className="link" onClick={() => void post({ action: "reset", n: c.n }, "Case cleared")}>Clear case</button>
        </div>
      </div>
    </details>
  );
}

function Survey({ answered, onSend }: { answered: boolean; onSend: (b: { item: string; groups: number; recovery: string }) => void }) {
  const [item, setItem] = useState("");
  const [groups, setGroups] = useState("1");
  const [recovery, setRecovery] = useState("");
  return (
    <form className="panel form" onSubmit={(e) => { e.preventDefault(); onSend({ item, groups: Number(groups), recovery }); }}>
      <label className="field">What did you lose?<input required maxLength={80} value={item} onChange={(e) => setItem(e.target.value)} /></label>
      <label className="field">How many WhatsApp groups did you ask?<input required type="number" min={0} max={20} value={groups} onChange={(e) => setGroups(e.target.value)} /></label>
      <fieldset className="field"><legend>When did you get it back?</legend>
        <div className="chips">{RECOVERY.map((r) => <button key={r} type="button" className="chip" aria-pressed={recovery === r} onClick={() => setRecovery(r)}>{r}</button>)}</div>
      </fieldset>
      <button className="pill spark" disabled={!recovery}>{answered ? "Update my answer" : "Send answer"}</button>
    </form>
  );
}

"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useApp } from "../components/app-context";
import { CaseSheet } from "../components/CaseSheet";
import { CaseStory } from "../components/CaseStory";
import { usePointerFrame } from "../components/motion";
import { Header } from "../components/Header";
import { HeroDeck } from "../components/HeroDeck";
import { HoloCard } from "../components/HoloCard";
import { Icon, Mark } from "../components/Icons";
import { ItemArt } from "../components/ItemArt";
import { Retrace } from "../components/Retrace";
import { Torch } from "../components/Torch";
import { ReportForm, type ReportStart } from "../components/ReportForm";
import { type CampusItem } from "../lib/campus";
import { api, embedPhoto, embedText, messageOf, toCanvas, useLoad } from "../lib/client";

type Sight = "" | "looking" | "done" | "off";
interface Filters { q: string; photo: string; zone: string; kind: string }

export default function UnLostPage() {
  const { email, ready, unread, config, withUser, toast } = useApp();
  const s = config.settings;
  const liveZones = config.zones.filter((z) => z.enabled);
  const ledItems = s.ledItems;
  const bannerToneStyles: Record<string, { background: string; border: string; color: string }> = {
    accent: { background: "var(--hot-soft)", border: "1px solid var(--hot-border)", color: "var(--bone)" },
    amber: { background: "rgba(255, 191, 96, 0.14)", border: "1px solid rgba(255, 191, 96, 0.44)", color: "#ffe7c2" },
    mint: { background: "rgba(100, 227, 172, 0.14)", border: "1px solid rgba(100, 227, 172, 0.44)", color: "#d5fced" },
    neutral: { background: "rgba(239, 236, 228, 0.08)", border: "1px solid rgba(239, 236, 228, 0.24)", color: "var(--bone)" },
  };
  const bannerStyle = bannerToneStyles[s.bannerTone] ?? bannerToneStyles.accent;
  const bannerNode = s.bannerEnabled && s.bannerText ? (
    <p
      role="status"
      style={{
        margin: s.bannerPlacement === "top" ? 0 : "0 0 14px",
        padding: s.bannerPlacement === "top" ? "10px 18px" : "8px 12px",
        borderRadius: s.bannerPlacement === "top" ? 0 : 12,
        textAlign: s.bannerPlacement === "top" ? "center" : "left",
        fontSize: 13.5,
        lineHeight: 1.4,
        ...bannerStyle,
      }}
    >
      {s.bannerText}
      {s.bannerLinkLabel && s.bannerLinkUrl && (
        <>
          {" "}
          <a
            href={s.bannerLinkUrl}
            style={{ color: "inherit", fontWeight: 700, textDecoration: "underline", textUnderlineOffset: 3 }}
            {...(s.bannerLinkUrl.startsWith("http") ? { target: "_blank", rel: "noreferrer" } : {})}
          >
            {s.bannerLinkLabel}
          </a>
        </>
      )}
    </p>
  ) : null;
  const [booted, setBooted] = useState(false);
  const [items, setItems] = useState<CampusItem[]>([]);
  const [deck, setDeck] = useState<CampusItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState("");
  const glow = useRef<HTMLElement>(null);
  const footGlow = useRef<HTMLElement>(null);
  const light = usePointerFrame((el, x, y, bounds) => {
    const deck = el.querySelector<HTMLElement>(".deck");
    if (deck) deck.style.perspectiveOrigin = `${30 + x * 40}% ${30 + y * 40}%`;
    if (glow.current) glow.current.style.transform = `translate3d(${(x - 0.7) * bounds.width}px, ${(y - 0.4) * bounds.height}px, 0)`;
  });
  const footLight = usePointerFrame((_, x, y, bounds) => {
    if (footGlow.current) footGlow.current.style.transform = `translate3d(${(x - 0.7) * bounds.width}px, ${(y - 0.5) * bounds.height}px, 0)`;
  });
  useEffect(() => {
    const io = new IntersectionObserver((entries) => {
      for (const entry of entries) entry.target.toggleAttribute("data-paused", !entry.isIntersecting);
    }, { rootMargin: "100px" });
    document.querySelectorAll(".board, .story-pin").forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  const topSearch = useRef<HTMLInputElement>(null);
  const boardSearch = useRef<HTMLInputElement>(null);
  const clearDraft = () => {
    if (topSearch.current) topSearch.current.value = "";
    if (boardSearch.current) boardSearch.current.value = "";
  };
  const embedding = useRef<{ input: string; result: Promise<string> } | null>(null);
  const [filters, setFilters] = useState<Filters>({ q: "", photo: "", zone: "all", kind: "all" });
  const [sight, setSight] = useState<Sight>("");
  const [openCase, setOpenCase] = useState("");
  const [report, setReport] = useState<ReportStart | null>(null);
  const run = useRef(0);
  const feats = useRef<HTMLDetailsElement>(null);

  // The menu link opens the features list as well as scrolling to it
  useEffect(() => {
    const show = () => { if (feats.current) feats.current.open = true; };
    if (window.location.hash === "#features") show();
    const click = (e: MouseEvent) => { if ((e.target as Element).closest?.('a[href$="#features"]')) show(); };
    document.addEventListener("click", click);
    return () => document.removeEventListener("click", click);
  }, []);

  /** Shows word matches at once, then re-ranks when CLIP has looked at the photos. */
  const search = useCallback(async (f: Filters) => {
    const id = ++run.current;
    const current = () => id === run.current;
    const query = (extra = {}) => api<CampusItem[]>("/api/search", "POST", { q: f.q, zone: f.zone, kind: f.kind, ...extra });
    setLoading(true);
    setFailed("");
    setSight(f.q || f.photo ? "looking" : "");
    // Start the model alongside keyword search and reuse only the current input across filters.
    const input = f.photo || f.q;
    if (!input) embedding.current = null;
    if (input && embedding.current?.input !== input) {
      const result = (f.photo ? embedPhoto(f.photo) : embedText(f.q)).catch(() => {
        if (embedding.current?.result === result) embedding.current = null;
        return "";
      });
      embedding.current = { input, result };
    }
    const vector = embedding.current?.result;
    try {
      if (!f.photo) {
        const list = await query();
        if (!current()) return;
        setItems(list);
        if (!f.q && f.zone === "all" && f.kind === "all") setDeck([...list.filter((i) => i.status !== "Returned"), ...list.filter((i) => i.status === "Returned")]);
        setLoading(false);
      }
      if (!f.q && !f.photo) return;
      const vec = await vector;
      if (!current()) return;
      if (!vec) {
        setSight("off");
        if (f.photo) setItems([]);
        return;
      }
      const ranked = await query(f.photo ? { photoVec: vec } : { textVec: vec });
      if (!current()) return;
      setItems(ranked);
      setSight("done");
    } catch (e) {
      if (current()) setFailed(messageOf(e));
    } finally {
      if (current()) setLoading(false);
      setBooted(true);
    }
  }, []);

  const reload = useCallback(() => search(filters), [search, filters]);
  useLoad(reload, email);

  // A direct link below the board can land among the cards when they arrive.
  useEffect(() => {
    if (!booted) return;
    const hash = window.location.hash.slice(1);
    if (!["retrace", "story", "features", "tags", "torch"].includes(hash)) return;
    const target = document.getElementById(hash);
    if (target) target.scrollIntoView({ behavior: "instant" });
  }, [booted]);

  // Links shared in group chats open straight on their case
  const ask = useRef(withUser);
  useEffect(() => { ask.current = withUser; });
  useLoad(useCallback(() => {
    if (!ready) return; // wait to know whether they're signed in
    const p = new URLSearchParams(window.location.search);
    const shared = p.get("case");
    if (shared) setOpenCase(shared);
    if (p.get("report")) ask.current(() => setReport({ kind: "Found" }));
    if (shared || p.get("report")) window.history.replaceState(null, "", window.location.pathname);
  }, [ready, setOpenCase, setReport]));

  const change = (f: Partial<Filters>) => setFilters((s) => ({ ...s, ...f }));
  const jump = () => document.getElementById("bests")?.scrollIntoView();
  const searchCases = () => {
    jump();
    document.querySelector<HTMLInputElement>("#bests .search input")?.focus({ preventScroll: true });
  };
  const startReport = (r: ReportStart) => withUser(() => setReport(r));
  const byWords = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    change({ q: String(new FormData(e.currentTarget).get("q") ?? "").trim(), photo: "" });
    jump();
  };
  const byPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const photo = (await toCanvas(file)).toDataURL("image/jpeg", 0.85);
      clearDraft();
      change({ q: "", photo, kind: "all" });
      jump();
    } catch (err) {
      toast(messageOf(err));
    }
  };
  const searching = Boolean(filters.q || filters.photo);

  const searchBox = (hot: boolean, placeholder: string) => (
    <form className="search" role="search" onSubmit={byWords}>
      <Icon name="search" />
      <input name="q" ref={hot ? topSearch : boardSearch} placeholder={placeholder}
        aria-label="Search lost and found items"
        onChange={(e) => {
          const other = hot ? boardSearch : topSearch;
          if (other.current) other.current.value = e.target.value;
        }} />
      {hot && s.showHeroKbd && (
        <button
          type="button"
          className="search-kbd"
          title="Quick jump (⌘K)"
          aria-label="Open quick jump"
          onClick={() => window.dispatchEvent(new KeyboardEvent("keydown", { key: "k", metaKey: true }))}
        >⌘K</button>
      )}
      <label className="cam" title="Search with a photo">
        <Icon name="camera" />
        <input type="file" accept="image/*" onChange={byPhoto} aria-label="Search with a photo" />
      </label>
      <button type="submit" className={`pill small ${hot ? "spark" : "light"}`}>Search</button>
    </form>
  );

  return (
    <>
      <Header onReport={() => startReport({ kind: "Found" })} onCase={setOpenCase} />
      {s.bannerPlacement === "top" && bannerNode}

      <main>
        <section
          id="hero"
          aria-label={`${s.siteName || "UnLost"} Lost and Found`}
          onPointerMove={light.move}
        >
          <div className="hero-light" aria-hidden="true"><i ref={glow} /></div>
          <div className="shell hero-grid">
            <div className="hero-copy">
              <h1>
                <span><i>{s.heroLines[0]}</i></span>
                <span><i>{s.heroLines[1]}</i></span>
                <span className="hot"><i>{s.heroLines[2]}</i></span>
                <span className="hot"><i>{s.heroLines[3]}</i></span>
              </h1>
              <p>{s.heroSubtext}</p>
              {s.bannerPlacement !== "top" && bannerNode}
              {searchBox(true, s.heroSearchPlaceholder)}
            </div>
            {booted && !loading && !deck.length ? (
              <div className="first-report">
                <ItemArt category="keys" priority />
                <div>
                  <button className="pill spark" onClick={() => startReport({ kind: "Lost" })}>{s.lostButtonLabel}</button>
                  <button className="pill ghost" onClick={() => startReport({ kind: "Found" })}>{s.foundButtonLabel}</button>
                </div>
              </div>
            ) : booted ? <HeroDeck items={deck} dealt onOpen={(i) => setOpenCase(i.id)} /> :
              <div className="deck deck-wait" aria-hidden="true"><Mark /></div>}
          </div>
        </section>

        {s.showMarquee && (
          <div className="board" aria-hidden="true">
            <div className="led">
              {[0, 1].map((k) => (
                <span key={k}>
                  {ledItems.map(([lead, accent]) => (
                    <span key={`${k}-${lead}-${accent}`}>{lead} <em>{accent}</em><b>/</b></span>
                  ))}
                </span>
              ))}
            </div>
          </div>
        )}

        <section id="bests" aria-label="Cases">
          <div className="shell">
            <div className="sec-head">
              <h2>{searching ? "Best matches" : s.casesTitle}</h2>
              <p aria-live="polite">{loading ? "Looking…" : `${items.length} ${items.length === 1 ? "case" : "cases"}`}</p>
            </div>

            <div className="tools">
              {searchBox(false, s.boardSearchPlaceholder)}
              <div className="seg" role="group" aria-label="Report type">
                {[["all", "All"], ["Found", "Found"], ["Lost", "Lost"]].map(([k, l]) => (
                  <button key={k} aria-pressed={filters.kind === k} onClick={() => change({ kind: k })}>{l}</button>
                ))}
              </div>
            </div>
            {searching && (
              <div className={`sight ${sight}`} role="status">
                {filters.photo && <Image unoptimized width={40} height={40} src={filters.photo} alt="The photo you’re searching with" />}
                <span>
                  {sight === "looking" && "Comparing with every photo. The first time takes a little longer while your phone downloads the matcher (about 45 MB)."}
                  {sight === "done" && (filters.photo ? "Ranked by how much each photo looks like yours." : "Ranked by comparing your words with each photo, plus place and wording.")}
                  {sight === "off" && (filters.photo ? "Photo matching couldn’t load. Check your connection, or search with words." : "Photo matching couldn’t load, so these match on words only.")}
                </span>
                <button className="link" onClick={() => { clearDraft(); change({ q: "", photo: "" }); }}>Clear search</button>
              </div>
            )}
            <div className="zones" role="group" aria-label="Campus zone">
              {[{ id: "all", label: "Everywhere" }, ...liveZones.filter((z) => z.isMain || deck.some((i) => i.zones.includes(z.id)))].map((z) => (
                <button key={z.id} aria-pressed={filters.zone === z.id} onClick={() => change({ zone: z.id })}>{z.label}</button>
              ))}
            </div>

            {failed ? (
              <div className="empty"><h3>Couldn’t load cases</h3><p>{failed}</p><button className="pill light" onClick={() => void reload()}>Try again</button></div>
            ) : items.length === 0 && !loading && sight !== "looking" ? (
              <div className="empty">
                <h3>{s.emptyCasesTitle}</h3>
                <p>{s.emptyCasesText}</p>
                <button className="pill spark" onClick={() => startReport({ kind: "Lost" })}>Report it lost <span className="ar" /></button>
              </div>
            ) : (
              <div className={`cases ${loading ? "busy" : ""}`}>
                {items.map((item) => <HoloCard key={item.id} item={item} onClick={() => setOpenCase(item.id)} />)}
              </div>
            )}
          </div>
        </section>

        {s.showRetrace && <Retrace items={deck} onOpen={(i) => setOpenCase(i.id)} onLost={() => startReport({ kind: "Lost" })} />}
        {s.showTorch && <Torch items={deck} onOpen={(i) => setOpenCase(i.id)} />}

        {s.showStory && (
          <section id="story" aria-label="How it works">
            <div className="shell"><h2 className="big">{s.storyTitle}</h2></div>
            <CaseStory onTry={searchCases} />
          </section>
        )}

        {s.showTagsSection && (
          <section id="tags" data-light aria-label="QR tags">
            <div className="shell tags-grid">
              <div className="tags-copy">
                <h2 className="big">{s.tagsTitle}</h2>
                <p>{s.tagsSubtext}</p>
                <Link className="pill dark" href="/tags">{s.tagsCtaLabel} <span className="ar" /></Link>
              </div>
              <div className="tags-art">
                <div className="tags-photo"><ItemArt category="earbuds" /></div>
                <div className="ping" aria-hidden="true"><span>Your tag was scanned</span><strong>Found near the library</strong></div>
              </div>
            </div>
          </section>
        )}

        {s.showFeaturesSection && (
          <section id="features" aria-label="What you can do">
            <div className="shell">
              <details ref={feats} open={s.featuresOpenDefault || undefined}>
                <summary><h2 className="big">{s.featuresTitle}</h2><i aria-hidden="true" /></summary>
                <ul className="feats">
                  <li><button onClick={searchCases}><b>Search in your words</b><span>Type “something for maths” and still find the calculator.</span></button></li>
                  <li>
                    <label>
                      <b>Search with a photo</b><span>Upload a picture of what you lost. We rank the photos that look like it.</span>
                      <input type="file" accept="image/*" onChange={byPhoto} />
                    </label>
                  </li>
                  <li><a href="#retrace"><b>Retrace your day</b><span>Tap buildings on the 3D campus and see what was found there.</span></a></li>
                  <li><button onClick={() => startReport({ kind: "Lost" })}><b>Report lost or found</b><span>Add a photo and cover any names or faces before you post it.</span></button></li>
                  <li><Link href="/desk"><b>Alerts and pickup codes{unread > 0 && <em>{unread} new</em>}</b><span>Your profile, matches, claims and single-use codes, all on your desk.</span></Link></li>
                  <li><Link href="/tags"><b>Print a QR tag</b><span>A finder scans it and you get an alert. They never see who you are.</span></Link></li>
                  <li><button onClick={searchCases}><b>Share a case</b><span>Open any case to send it to your WhatsApp group or copy its link.</span></button></li>
                  <li><Link href="/desk#album"><b>Thank-you stamps</b><span>Thank your finder with a note, and collect stamps for what you return.</span></Link></li>
                </ul>
              </details>
            </div>
          </section>
        )}
      </main>

      <footer id="foot" onPointerMove={footLight.move}>
        <div className="foot-light" aria-hidden="true"><i ref={footGlow} /></div>
        <div className="shell">
          <h2>{s.footerHeadline}<span>.</span></h2>
          <div className="foot-cta">
            <button className="pill spark" onClick={() => startReport({ kind: "Found" })}>{s.foundButtonLabel} <span className="ar" /></button>
            <button className="pill ghost" onClick={() => startReport({ kind: "Lost" })}>{s.lostButtonLabel}</button>
          </div>
          <div className="foot-end">
            <span>{s.footerCredit}</span>
            <Link href="/privacy">Privacy policy</Link>
            <span>{s.campusLabel}</span>
          </div>
        </div>
      </footer>

      {openCase && (
        <CaseSheet
          id={openCase}
          onClose={() => setOpenCase("")}
          onChanged={() => void reload()}
          onFoundIt={(category) => { setOpenCase(""); startReport({ kind: "Found", category }); }}
        />
      )}
      {report && (
        <ReportForm
          start={report}
          onClose={() => setReport(null)}
          onDone={(r, kind) => {
            setReport(null);
            clearDraft();
            setFilters({ q: "", photo: "", zone: "all", kind: "all" });
            toast(
              kind === "Lost"
                ? r.matches ? `${r.caseCode} posted. We already found ${r.matches} possible ${r.matches === 1 ? "match" : "matches"}.` : `${r.caseCode} posted. We’ll alert you when something matches.`
                : r.matches ? `${r.caseCode} posted. We alerted ${r.matches === 1 ? "a possible owner" : `${r.matches} possible owners`}.` : `${r.caseCode} posted. Thank you.`
            );
            setOpenCase(r.id);
          }}
        />
      )}
    </>
  );
}

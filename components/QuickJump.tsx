"use client";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CampusItem } from "../lib/campus";
import { api } from "../lib/client";
import { Icon } from "./Icons";
import { artSrc } from "./ItemArt";

interface Stop { href: string; label: string; note: string; icon: Parameters<typeof Icon>[0]["name"]; tint: string }

/** Search box over everything: press / or Ctrl K on any page. */
export function QuickJump({ pages, onCase, onReport }: { pages: readonly Stop[]; onCase?: (id: string) => void; onReport?: () => void }) {
  const box = useRef<HTMLDialogElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const [q, setQ] = useState("");
  const [at, setAt] = useState(0);
  const [cases, setCases] = useState<CampusItem[]>([]);

  const open = useCallback(() => {
    if (document.querySelector("dialog[open]")) return;
    setQ("");
    setAt(0);
    box.current?.showModal();
    void api<CampusItem[]>("/api/search", "POST", {}).then(setCases, () => {});
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const typing = (e.target as Element).closest?.("input, textarea, select, [contenteditable]");
      const slash = e.key === "/" && !typing && !e.metaKey && !e.ctrlKey && !e.altKey;
      if (!slash && !(e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey))) return;
      e.preventDefault();
      open();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open]);

  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (t: string) => words.every((w) => t.toLowerCase().includes(w));
  const hits: { key: string; href: string; label: string; note: string; art: string; id: string; icon?: Stop["icon"]; tint?: string }[] = [
    ...cases.filter((c) => c.status !== "Returned" && has(`${c.title} ${c.caseCode} ${c.place} ${c.category} ${c.kind}`)).slice(0, words.length ? 6 : 3)
      .map((c) => ({ key: c.id, href: `/?case=${encodeURIComponent(c.id)}`, label: c.title, note: `${c.caseCode}, ${c.kind.toLowerCase()} at ${c.place}`, art: artSrc(c.category, c.photo), id: c.id })),
    ...pages.filter((p) => has(`${p.label} ${p.note}`)).map((p) => ({ ...p, key: p.href, art: "", id: "" })),
  ];
  const on = Math.min(at, hits.length - 1);
  const move = (by: number) => {
    const next = (on + by + hits.length) % hits.length;
    setAt(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  };

  return (
    <>
      <button className="jump-btn" onClick={open} aria-label="Quick jump" title="Quick jump (press /)"><Icon name="search" /></button>
      <dialog ref={box} className="jump" aria-label="Quick jump" onMouseDown={(e) => { if (e.target === box.current) box.current.close(); }}>
        <div className="jump-top">
          <input
            value={q}
            onChange={(e) => { setQ(e.target.value); setAt(0); }}
            onKeyDown={(e) => {
              if (!hits.length) return;
              if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
              if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
              if (e.key === "Enter") { e.preventDefault(); list.current?.querySelector<HTMLElement>("[aria-selected=true]")?.click(); }
            }}
            placeholder="Where to?"
            aria-label="Search cases and pages"
            role="combobox"
            aria-expanded="true"
            aria-controls="jump-list"
            aria-activedescendant={hits.length ? `jump-${on}` : undefined}
            autoComplete="off"
          />
          <button className="round" onClick={() => box.current?.close()} aria-label="Close"><Icon name="close" /></button>
        </div>
        <ul id="jump-list" role="listbox" aria-label="Results" ref={list}>
          {hits.map((h, i) => (
            <li key={h.key} role="presentation">
              <Link
                id={`jump-${i}`}
                role="option"
                aria-selected={i === on}
                tabIndex={-1}
                href={h.href}
                onMouseMove={() => { if (i !== on) setAt(i); }}
                onClick={(e) => {
                  box.current?.close();
                  // Already on the home page: open it here instead of reloading
                  if (h.id && onCase) { e.preventDefault(); onCase(h.id); }
                  if (h.href === "/?report=1" && onReport) { e.preventDefault(); onReport(); }
                }}
              >
                {h.art ? <Image unoptimized width={44} height={44} src={h.art} alt="" /> : <i style={{ background: h.tint }}>{h.icon && <Icon name={h.icon} />}</i>}
                <span><b>{h.label}</b>{h.note}</span>
              </Link>
            </li>
          ))}
        </ul>
        {!hits.length && <p>Nothing matches that. Try “calculator” or “library”.</p>}
      </dialog>
    </>
  );
}

"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import type { CampusItem } from "../lib/campus";
import { HoloCard } from "./HoloCard";

/** Hero coverflow: one live case per category, with 3D-map-style drag, swipe and trackpad gestures. */
export function HeroDeck({
  items,
  dealt,
  onOpen,
}: {
  items: CampusItem[];
  dealt: boolean;
  onOpen: (item: CampusItem) => void;
}) {
  const cards = useMemo(() => {
    const seen = new Set<string>();
    return items.filter((i) => !seen.has(i.category) && seen.add(i.category)).slice(0, 5);
  }, [items]);

  const deckRef = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState(0);
  const [drag, setDrag] = useState(0); // fractional card shift during live drag/swipe
  const [dragging, setDragging] = useState(false);

  const ptr = useRef<{ id: number; x: number; y: number; x0: number; t: number; moved: boolean } | null>(null);
  const swiped = useRef(false);
  const wheelAcc = useRef(0);
  const wheelReset = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wheelCooldown = useRef(0);

  const n = cards.length;
  const active = n ? ((picked % n) + n) % n : 0;
  const step = useCallback((by: number) => {
    if (!n) return;
    setPicked((prev) => ((prev + by) % n + n) % n);
  }, [n]);

  // Trackpad two-finger horizontal swipe (matches UnLost's 3D map wheel gesture feel)
  useEffect(() => {
    const el = deckRef.current;
    if (!el || !n) return;
    const onWheel = (e: WheelEvent) => {
      const horiz = Math.abs(e.deltaX) > Math.abs(e.deltaY);
      if (!horiz && !e.shiftKey) return;
      const dx = horiz ? e.deltaX : e.deltaY;
      if (Math.abs(dx) < 0.5) return;
      e.preventDefault(); // stop browser back/forward navigation swipe on trackpad

      const now = e.timeStamp;
      if (now < wheelCooldown.current) return;

      wheelAcc.current += dx;
      const preview = Math.max(-0.55, Math.min(0.55, wheelAcc.current / 180));
      setDragging(true);
      setDrag(preview);

      if (Math.abs(wheelAcc.current) >= 72) {
        step(wheelAcc.current > 0 ? 1 : -1);
        wheelAcc.current = 0;
        wheelCooldown.current = now + 260;
        setDragging(false);
        setDrag(0);
      }

      if (wheelReset.current) clearTimeout(wheelReset.current);
      wheelReset.current = setTimeout(() => {
        wheelAcc.current = 0;
        setDragging(false);
        setDrag(0);
      }, 150);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("wheel", onWheel);
      if (wheelReset.current) clearTimeout(wheelReset.current);
    };
  }, [n, step]);

  if (!n) return <div className="deck" aria-hidden="true" />;

  const finishDrag = (endX: number, endTime: number, cancelled = false) => {
    const state = ptr.current;
    ptr.current = null;
    if (!state) return;
    const dx = endX - state.x0;
    const dt = Math.max(12, endTime - state.t);
    const vx = (endX - state.x) / dt; // px/ms

    setDragging(false);
    setDrag(0);

    if (!cancelled && state.moved) {
      swiped.current = true;
      if (Math.abs(dx) > 42 || Math.abs(vx) > 0.35) {
        const dir = Math.abs(dx) > 20 ? (dx < 0 ? 1 : -1) : (vx < 0 ? 1 : -1);
        step(dir);
      }
    }
  };

  return (
    <div className="deck-wrap">
      <div
        ref={deckRef}
        className={`deck ${dealt ? "dealt" : ""} ${dragging ? "dragging" : ""}`}
        role="region"
        aria-roledescription="carousel"
        aria-label="Featured lost and found cases"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
          if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
        }}
        onPointerDown={(e) => {
          if (e.pointerType === "mouse" && e.button !== 0) return;
          ptr.current = { id: e.pointerId, x: e.clientX, y: e.clientY, x0: e.clientX, t: e.timeStamp, moved: false };
          swiped.current = false;
        }}
        onPointerMove={(e) => {
          const s = ptr.current;
          if (!s || s.id !== e.pointerId) return;
          const dx = e.clientX - s.x0;
          const dy = e.clientY - s.y;
          if (!s.moved) {
            // Let vertical page scroll win on touch if the user moves mostly vertically
            if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
              ptr.current = null;
              return;
            }
            if (Math.abs(dx) < 8) return;
            s.moved = true;
            e.currentTarget.setPointerCapture?.(e.pointerId);
            setDragging(true);
          }
          const span = Math.max(150, (deckRef.current?.clientWidth ?? 360) * 0.48);
          setDrag(Math.max(-0.85, Math.min(0.85, -dx / span)));
          s.x = e.clientX;
          s.t = e.timeStamp;
        }}
        onPointerUp={(e) => {
          if (ptr.current?.id === e.pointerId) finishDrag(e.clientX, e.timeStamp, false);
        }}
        onPointerCancel={(e) => {
          if (ptr.current?.id === e.pointerId) finishDrag(e.clientX, e.timeStamp, true);
        }}
        onClickCapture={(e) => {
          if (swiped.current) {
            e.preventDefault();
            e.stopPropagation();
            swiped.current = false;
          }
        }}
      >
        {cards.map((item, i) => {
          let baseD = (i - active + n) % n;
          if (baseD > n / 2) baseD -= n;
          const d = baseD - drag;
          const a = Math.abs(d);
          return (
            <div
              key={item.id}
              className="deck-slot"
              style={{ "--d": d, "--a": a, zIndex: 10 - Math.round(Math.abs(baseD)) } as CSSProperties}
            >
              <HoloCard
                item={item}
                priority={baseD === 0}
                tabIndex={baseD === 0 ? 0 : -1}
                label={baseD === 0 ? undefined : `Bring ${item.title} to the front`}
                onClick={() => (baseD === 0 ? onOpen(item) : setPicked(i))}
              />
            </div>
          );
        })}
      </div>
      <div className="deck-nav">
        <button type="button" className="round" onClick={() => step(-1)} aria-label="Previous case">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" /></svg>
        </button>
        <span aria-live="polite">{cards[active].title}</span>
        <button type="button" className="round" onClick={() => step(1)} aria-label="Next case">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" /></svg>
        </button>
      </div>
    </div>
  );
}

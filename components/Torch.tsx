"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import type { CampusItem } from "../lib/campus";
import { usePointerFrame } from "./motion";
import { artSrc } from "./ItemArt";

/** left, top, width, tilt on wide screens, then left, top, width on phones */
const SPOTS = [
  ["60%", "31%", "25vw", "9deg", "63%", "20%", "62vw"],
  ["85%", "42%", "24vw", "7deg", "86%", "47%", "54vw"],
  ["37%", "26%", "20vw", "-12deg", "18%", "36%", "52vw"],
  ["62%", "78%", "22vw", "14deg", "60%", "62%", "50vw"],
  ["92%", "86%", "20vw", "-10deg", "14%", "66%", "46vw"],
];
const place = (i: number) => {
  const [l, t, w, a, ml, mt, mw] = SPOTS[i];
  return { "--l": l, "--t": t, "--w": w, "--a": a, "--ml": ml, "--mt": mt, "--mw": mw } as React.CSSProperties;
};

/** Curated studio preview items shown only when no open Found cases exist yet. */
const PREVIEW_ITEMS: { id: string; title: string; subtitle: string; src: string }[] = [
  { id: "preview-calculator", title: "Scientific Calculator", subtitle: "Example · Academic Block", src: "/items/calculator.webp" },
  { id: "preview-earbuds", title: "Wireless Earbuds", subtitle: "Example · Central Library", src: "/items/earbuds.webp" },
  { id: "preview-keys", title: "Hostel Keys", subtitle: "Example · Aravali Hostel", src: "/items/keys.webp" },
  { id: "preview-charger", title: "Laptop Charger", subtitle: "Example · Lecture Theatre", src: "/items/charger.webp" },
  { id: "preview-id", title: "Student ID Card", subtitle: "Example · Main Gate Desk", src: "/items/idcard.webp" },
];

/** Found items lying in the dark. The pointer is the light; without one it wanders between them. */
export function Torch({ items, onOpen, onFallback }: {
  items: CampusItem[];
  onOpen: (i: CampusItem) => void;
  onFallback?: () => void;
}) {
  const realFound = items.filter((i) => i.kind === "Found" && i.status !== "Returned" && artSrc(i.category, i.photo)).slice(0, SPOTS.length);
  const isPreview = realFound.length === 0;
  const display = isPreview
    ? PREVIEW_ITEMS.map((p) => ({ key: p.id, title: p.title, subtitle: p.subtitle, src: p.src, label: `${p.title} (${p.subtitle})`, real: undefined as CampusItem | undefined }))
    : realFound.map((i) => ({ key: i.id, title: i.title, subtitle: `${i.place}, ${i.timeApprox}`, src: artSrc(i.category, i.photo)!, label: `${i.title}, ${i.place}. Open case ${i.caseCode}`, real: i }));
  const count = display.length;
  const box = useRef<HTMLElement>(null);
  const aim = useRef({ x: 0.6, y: 0.31, until: 0 });
  const wake = useRef<() => void>(() => {});
  const point = (x: number, y: number, hold: number) => {
    aim.current = { x, y, until: performance.now() + hold };
    wake.current();
  };
  const pointer = usePointerFrame((_, x, y) => point(x, y, 3500));
  const [hit, setHit] = useState(-1);

  useEffect(() => {
    const el = box.current;
    if (!el || !count) return;
    const mask = el.querySelector<HTMLElement>(".torch-mask")!;
    const art = el.querySelector<HTMLElement>(".torch-lit")!;
    const warm = el.querySelector<HTMLElement>(".torch-warm")!;
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    let { x, y } = aim.current;
    let frame = 0, last = 0, prev = -2, visible = false;
    let width = 0, height = 0;
    let spots: { x: number; y: number }[] = [];
    function schedule() {
      if (visible && !frame) frame = requestAnimationFrame(tick);
    }
    function measure() {
      width = el!.clientWidth;
      height = el!.clientHeight;
      spots = [...el!.querySelectorAll<HTMLElement>(".torch-spot")].map((s) => ({
        x: s.offsetLeft, y: s.offsetTop,
      }));
      art.style.width = width + "px";
      art.style.height = height + "px";
      schedule();
    }
    function tick(now: number) {
      frame = 0;
      if (!width || !height || !spots.length) return;
      const still = reduced.matches;
      if (now > aim.current.until && !still) {
        const s = spots[Math.floor(now / 2600) % spots.length];
        aim.current.x = s.x / width + Math.sin(now / 900) * 0.015;
        aim.current.y = s.y / height + Math.cos(now / 700) * 0.02;
      }
      // Match the original 60 Hz easing on high refresh rate displays too.
      const dt = last ? Math.min(50, now - last) : 1000 / 60;
      last = now;
      const k = still ? 1 : 1 - Math.pow(0.925, dt * 0.06);
      x += (aim.current.x - x) * k;
      y += (aim.current.y - y) * k;
      const cx = x * width, cy = y * height;
      // Move a fixed-size mask and cancel its motion on the photos beneath it.
      mask.style.transform = warm.style.transform = `translate3d(${cx}px,${cy}px,0)`;
      art.style.transform = `translate3d(${-cx}px,${-cy}px,0)`;
      let near = -1, best = Math.max(110, width * 0.1);
      spots.forEach((s, i) => {
        const d = Math.hypot(s.x - cx, s.y - cy);
        if (d < best) { best = d; near = i; }
      });
      if (prev !== near) setHit(prev = near);
      if (!still) schedule();
    }
    wake.current = schedule;
    const io = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) schedule();
      else { cancelAnimationFrame(frame); frame = last = 0; }
    });
    const resize = new ResizeObserver(measure);
    resize.observe(el);
    reduced.addEventListener("change", schedule);
    io.observe(el);
    return () => {
      reduced.removeEventListener("change", schedule);
      resize.disconnect();
      io.disconnect();
      cancelAnimationFrame(frame);
      wake.current = () => {};
    };
  }, [count]);

  const art = display.map((d, n) => <Image unoptimized width={180} height={240} key={d.key} src={d.src} alt="" style={place(n)} loading="lazy" />);
  const lit = display[hit];

  return (
    <section
      id="torch"
      ref={box}
      className={lit ? "hit" : ""}
      aria-label="Items found on campus"
      onPointerMove={pointer.move}
    >
      <div className="torch-dim" aria-hidden="true">{art}</div>
      <div className="torch-mask" aria-hidden="true"><div className="torch-lit">{art}</div></div>
      <div className="torch-warm" aria-hidden="true" />
      {display.map((d, n) => (
        <button
          key={d.key}
          className="torch-spot"
          style={place(n)}
          aria-label={d.label}
          onFocus={(e) => {
            const s = e.currentTarget, p = s.offsetParent as HTMLElement;
            point(s.offsetLeft / p.clientWidth, s.offsetTop / p.clientHeight, 8000);
          }}
          onClick={() => (d.real ? onOpen(d.real) : onFallback?.())}
        />
      ))}
      <div className="torch-copy shell">
        <div>
          <h2 className="big">Shine a light<span>Is it yours?</span></h2>
          <p>
            {isPreview
              ? "Example preview while no open found cases are posted. Move the light, or report something you found to light it up live."
              : "These were found on campus and are waiting for their owners. Move the light, then tap one to open its case."}
          </p>
        </div>
        <div className="torch-tell" aria-hidden="true">{lit && <><b>{lit.title}</b><span>{lit.subtitle}</span></>}</div>
      </div>
    </section>
  );
}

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

/** Active campus items lying in the dark. Appears only when real open products exist; hides when empty. */
export function Torch({ items, onOpen }: {
  items: CampusItem[];
  onOpen: (i: CampusItem) => void;
}) {
  const openWithArt = items.filter((i) => i.status !== "Returned" && artSrc(i.category, i.photo));
  const foundFirst = [
    ...openWithArt.filter((i) => i.kind === "Found"),
    ...openWithArt.filter((i) => i.kind !== "Found"),
  ];
  const lying = foundFirst.slice(0, SPOTS.length);
  const count = lying.length;
  const hasLost = lying.some((i) => i.kind !== "Found");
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

  if (!count) return null;
  const art = lying.map((i, n) => <Image unoptimized width={180} height={240} key={i.id} src={artSrc(i.category, i.photo)!} alt="" style={place(n)} loading="lazy" />);
  const lit = lying[hit];

  return (
    <section
      id="torch"
      ref={box}
      className={lit ? "hit" : ""}
      aria-label="Open items on campus"
      onPointerMove={pointer.move}
    >
      <div className="torch-dim" aria-hidden="true">{art}</div>
      <div className="torch-mask" aria-hidden="true"><div className="torch-lit">{art}</div></div>
      <div className="torch-warm" aria-hidden="true" />
      {lying.map((i, n) => (
        <button
          key={i.id}
          className="torch-spot"
          style={place(n)}
          aria-label={`${i.kind}: ${i.title}, ${i.place}. Open case ${i.caseCode}`}
          onFocus={(e) => {
            const s = e.currentTarget, p = s.offsetParent as HTMLElement;
            point(s.offsetLeft / p.clientWidth, s.offsetTop / p.clientHeight, 8000);
          }}
          onClick={() => onOpen(i)}
        />
      ))}
      <div className="torch-copy shell">
        <div>
          <h2 className="big">Shine a light<span>{hasLost ? "Seen one?" : "Is it yours?"}</span></h2>
          <p>
            {hasLost
              ? "Move the light over open campus reports, then tap one to open its case."
              : "These were found on campus and are waiting for their owners. Move the light, then tap one to open its case."}
          </p>
        </div>
        <div className="torch-tell" aria-hidden="true">{lit && <><b>{lit.title}</b><span>{lit.kind} · {lit.place}, {lit.timeApprox}</span></>}</div>
      </div>
    </section>
  );
}

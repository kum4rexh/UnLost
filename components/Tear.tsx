"use client";

import { useRef, useState } from "react";
import { ItemArt } from "./ItemArt";

/** Drag-to-tear behaviour for the end of a ticket. A short pull springs back. */
export function useTear(onTear: () => void) {
  const from = useRef<number | null>(null);
  const [pull, setPull] = useState(0);
  const end = () => { from.current = null; setPull(0); };
  return {
    style: pull ? { transform: `translate(${pull * 0.5}px, ${pull * 0.06}px) rotate(${Math.min(24, pull * 0.13)}deg)`, transition: "none" } : undefined,
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      from.current = e.clientX;
      e.currentTarget.setPointerCapture(e.pointerId);
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      if (from.current === null) return;
      const by = Math.max(0, e.clientX - from.current);
      if (by > Math.max(48, Math.min(130, e.currentTarget.offsetWidth * 0.55))) { end(); onTear(); }
      else setPull(by);
    },
    onPointerUp: end,
    onPointerCancel: end,
  };
}

/** Home page sample of the pickup pass. */
export function TearDemo() {
  const [torn, setTorn] = useState(false);
  const tear = useTear(() => setTorn(true));
  return (
    <section id="tear" data-light aria-label="Pickup pass">
      <div className="shell">
        <div className="rt-head">
          <h2 className="big">Tear to<br />take it home</h2>
          <p>The finder checks your code. You tear off the end of your pass, and the case closes for good. Try it on this sample.</p>
        </div>
        <div className={`tix ${torn ? "torn" : ""}`}>
          <div className="tix-main">
            <ItemArt category="calculator" />
            <div className="tix-text"><b>Black device</b><span>Sample pickup pass</span></div>
            <strong className="tix-seal">Home</strong>
          </div>
          <div className="tix-stub" {...tear} aria-hidden="true"><b>K7M<br />214</b><span>Drag to tear</span></div>
        </div>
        <button className="pill dark" onClick={() => setTorn((t) => !t)}>{torn ? "Try it again" : "Tear it for me"}</button>
      </div>
    </section>
  );
}

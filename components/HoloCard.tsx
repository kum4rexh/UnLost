"use client";

import { useRef } from "react";
import type { CampusItem } from "../lib/campus";
import { usePointerFrame } from "./motion";
import { ItemArt } from "./ItemArt";

/** Titanium-edged case card. Foil stays quiet until the pointer moves across it. */
export function HoloCard({
  item,
  onClick,
  tabIndex = 0,
  label,
  priority,
}: {
  item: CampusItem;
  onClick?: () => void;
  tabIndex?: number;
  label?: string;
  priority?: boolean;
}) {
  const ref = useRef<HTMLButtonElement>(null);

  const tilt = usePointerFrame((el, x, y) => {
    const px = Math.min(1, Math.max(0, x));
    const py = Math.min(1, Math.max(0, y));
    el.style.setProperty("--rx", `${((0.5 - py) * 13).toFixed(2)}deg`);
    el.style.setProperty("--ry", `${((px - 0.5) * 15).toFixed(2)}deg`);
    el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
    el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
    el.style.setProperty("--angle", `${Math.round(px * 220 + py * 140)}deg`);
  });

  const handleLeave = () => {
    tilt.cancel();
    ref.current?.style.setProperty("--rx", "0deg");
    ref.current?.style.setProperty("--ry", "0deg");
  };

  const tone = item.status === "Returned" ? "returned" : item.status === "At desk" ? "held" : "open";

  return (
    <button
      ref={ref}
      type="button"
      tabIndex={tabIndex}
      onClick={onClick}
      onPointerMove={(e) => { if (e.pointerType === "mouse") tilt.move(e); }}
      onPointerLeave={handleLeave}
      className="holo group"
      aria-label={label ?? `${item.title}, ${item.place}, ${item.status}. Open case ${item.caseCode}`}
    >
      <span className="holo-face">
        <span className="holo-art">
          <ItemArt title={item.title} category={item.category} photo={item.photo} priority={priority} />
        </span>
        <span className="holo-foil" aria-hidden="true" />
        <span className="holo-top">
          <span className="holo-code">{item.caseCode}</span>
          <span className={`status ${tone}`}>{item.kind === "Lost" && item.status === "Open" ? "Lost" : item.status}</span>
        </span>
        <span className="holo-plate">
          <span className="holo-title">{item.title}</span>
          <span className="holo-meta">
            <span>{item.place}</span>
            <span>{item.timeApprox}</span>
          </span>
          {item.reasons.length > 0 && <span className="holo-match">{item.reasons.slice(0, 2).join(". ")}</span>}
        </span>
      </span>
    </button>
  );
}

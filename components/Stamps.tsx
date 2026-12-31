"use client";

import Image from "next/image";
import { useState } from "react";
import type { StampView } from "../lib/campus";
import { artSrc } from "./ItemArt";

const INKS = ["#0f5a68", "#a03a78", "#1d6b4a", "#3b3f9c", "#8a4a12"];
const TILT = [-3, 2, -1.5, 3, -2];

/** A thank-you stamp. The owner's note is on the back. */
function Stamp({ stamp, n }: { stamp: StampView; n: number }) {
  const [over, setOver] = useState(false);
  const src = artSrc(stamp.category);
  return (
    <button
      className="pstamp"
      aria-pressed={over}
      aria-label={over ? `${stamp.title}. ${stamp.note}` : `${stamp.title} stamp. Turn over`}
      onClick={() => setOver((o) => !o)}
      style={{ "--ink2": INKS[n % INKS.length], "--a": `${TILT[n % TILT.length]}deg` } as React.CSSProperties}
    >
      <span className="pstamp-in">
        <span className="pstamp-face"><span className="pstamp-pic">{src && <Image unoptimized width={120} height={120} src={src} alt="" loading="lazy" />}<em>{stamp.title}</em></span></span>
        <span className="pstamp-face back"><q>{stamp.note}</q><small>{stamp.place}</small></span>
      </span>
    </button>
  );
}

export const StampAlbum = ({ stamps }: { stamps: StampView[] }) => (
  <div className="album">{stamps.map((s, i) => <Stamp key={s.id} stamp={s} n={i} />)}</div>
);

const SAMPLES: StampView[] = [
  { id: "a", title: "Room keys", category: "keys", place: "Aravali Hostel", note: "You saved me a night outside. Thank you!" },
  { id: "b", title: "ID card", category: "id", place: "Main Gate Desk", note: "Got it back an hour before my exam." },
  { id: "c", title: "Earbuds", category: "earbuds", place: "Central Library", note: "Did not think I would see these again." },
  { id: "d", title: "Calculator", category: "calculator", place: "Academic Block", note: "Moon sticker and all. You are the best." },
];

export function StampsDemo() {
  return (
    <section id="stamps" aria-label="Thank-you stamps">
      <div className="shell">
        <div className="rt-head">
          <h2 className="big">Good finds<br />get stamps</h2>
          <p>Give something back and its owner can send you a stamp with a note. They collect on your desk, where only you see them. Turn one of these samples over.</p>
        </div>
        <StampAlbum stamps={SAMPLES} />
      </div>
    </section>
  );
}

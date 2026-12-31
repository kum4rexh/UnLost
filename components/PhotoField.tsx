"use client";

import { useRef, useState } from "react";
import { messageOf, toCanvas } from "../lib/client";
import { Icon } from "./Icons";

/** Picks a photo and lets the reporter paint over names, roll numbers or faces before it leaves the phone. */
export function PhotoField({ label, hint, required, onChange }: {
  label: string;
  hint?: string;
  required?: boolean;
  onChange: (dataUrl: string) => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const original = useRef<HTMLCanvasElement | null>(null);
  const last = useRef<{ x: number; y: number } | null>(null);
  const [has, setHas] = useState(false);
  const [covered, setCovered] = useState(false);
  const [error, setError] = useState("");

  const draw = () => {
    const c = canvas.current;
    const o = original.current;
    if (!c || !o) return;
    c.width = o.width;
    c.height = o.height;
    c.getContext("2d")!.drawImage(o, 0, 0);
    setCovered(false);
    onChange(c.toDataURL("image/jpeg", 0.8));
  };

  const at = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * e.currentTarget.width,
      y: ((e.clientY - r.top) / r.height) * e.currentTarget.height,
    };
  };

  const paint = (to: { x: number; y: number }) => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!c || !g || !last.current) return;
    g.strokeStyle = "#071419";
    g.lineCap = "round";
    g.lineWidth = Math.max(c.width, c.height) * 0.055;
    g.beginPath();
    g.moveTo(last.current.x, last.current.y);
    g.lineTo(to.x + 0.01, to.y);
    g.stroke();
    last.current = to;
  };

  const stop = () => {
    if (!last.current || !canvas.current) return;
    last.current = null;
    setCovered(true);
    onChange(canvas.current.toDataURL("image/jpeg", 0.8));
  };

  return (
    <div className="photo-field">
      <label className={`drop ${has ? "has" : ""}`}>
        <Icon name="camera" />
        <span>{has ? "Change photo" : label}</span>
        <input
          type="file"
          accept="image/*"
          required={required && !has}
          onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            setError("");
            try {
              original.current = await toCanvas(file);
              setHas(true);
              draw();
            } catch (err) {
              setError(messageOf(err));
            }
          }}
        />
      </label>
      {!has && hint && <p className="hint">{hint}</p>}
      {error && <p className="error" role="alert">{error}</p>}
      <div hidden={!has}>
        <canvas
          ref={canvas}
          aria-label="Your photo. Drag over anything private to cover it."
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            last.current = at(e);
            paint(last.current);
          }}
          onPointerMove={(e) => last.current && paint(at(e))}
          onPointerUp={stop}
          onPointerCancel={stop}
        />
        <div className="photo-tools">
          <span>Drag over names, faces or numbers to cover them.</span>
          {covered && <button type="button" className="link" onClick={draw}>Undo covering</button>}
        </div>
      </div>
    </div>
  );
}

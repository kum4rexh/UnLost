"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Icon } from "./Icons";

/** Native modal: focus stays inside, Escape and the backdrop close it, the page behind can't scroll. */
export function Dialog({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => el?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={`dialog ${wide ? "wide" : ""}`}
      aria-label={title}
      onCancel={(e) => {
        if (e.target !== ref.current) return; // a file picker inside was cancelled
        e.preventDefault();
        onClose();
      }}
      onMouseDown={(e) => { if (e.target === ref.current) onClose(); }}
    >
      <div className="dialog-body">
        <button type="button" className="round dialog-x" onClick={onClose} aria-label="Close"><Icon name="close" /></button>
        {children}
      </div>
    </dialog>
  );
}

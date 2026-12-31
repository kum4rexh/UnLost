"use client";

import { useEffect, useRef, useState } from "react";
import { observeLine } from "./motion";
import { ItemArt } from "./ItemArt";

const STEPS = [
  {
    title: "Someone finds it",
    body: "The finder posts a front photo and writes what they see: “black device”. One small detail stays out of the public report.",
  },
  {
    title: "You search your way",
    body: "You type “scientific calculator”. UnLost compares your words with the photo itself, so the report turns up even though no word matches.",
  },
  {
    title: "Only you know the clue",
    body: "To claim it, describe what the photo doesn’t show, like a moon sticker under the cover. The finder reads it privately and can ask for an older photo.",
  },
  {
    title: "One code, one handover",
    body: "Once approved, you get the pickup point and a code. The finder checks it, you confirm you’ve got it, and it never works again.",
  },
];

/** Pinned photo that changes as the four steps scroll past it. */
export function CaseStory({ onTry }: { onTry: () => void }) {
  const [step, setStep] = useState(0);
  const refs = useRef<(HTMLLIElement | null)[]>([]);

  useEffect(() => {
    const steps = refs.current.filter((el): el is HTMLLIElement => !!el);
    return observeLine(steps, () => innerHeight * (innerWidth <= 960 ? 0.76 : 0.6), (entries) => {
      for (const e of entries) {
        if (e.isIntersecting) setStep(Number((e.target as HTMLElement).dataset.step));
      }
    });
  }, []);

  return (
    <div className="story shell">
      <div className="story-pin">
        <div className={`stage s${step}`} aria-hidden="true">
          <ItemArt category="calculator" />
          <i className="corner tl" /><i className="corner tr" /><i className="corner bl" /><i className="corner br" />
          <div className="stage-layer l0">
            <span className="note">Finder wrote</span>
            <strong>Black device</strong>
          </div>
          <div className="beam" />
          <div className="stage-layer l1">
            <div><span className="note">Finder wrote</span><strong>Black device</strong></div>
            <svg viewBox="0 0 120 12"><path d="M2 6h116" /><circle cx="4" cy="6" r="4" /><circle cx="116" cy="6" r="4" /></svg>
            <div><span className="note">You searched</span><strong>Scientific calculator</strong></div>
          </div>
          <div className="stage-layer l2">
            <svg className="lock" viewBox="0 0 48 48"><rect x="9" y="21" width="30" height="21" rx="5" /><path d="M15 21v-6a9 9 0 0 1 18 0v6" /></svg>
            <strong>Hidden clue</strong>
            <span className="redact"><i /><i /><i /><i /></span>
          </div>
          <div className="stage-layer l3">
            <span className="note">Private pickup code</span>
            <strong className="code">•••-•••</strong>
            <span className="note">Works once</span>
          </div>
        </div>
      </div>
      <ol className="story-steps">
        {STEPS.map((s, i) => (
          <li
            key={s.title}
            data-step={i}
            ref={(el) => { refs.current[i] = el; }}
            className={step === i ? "on" : ""}
          >
            <span className="n">{i + 1}</span>
            <h3>{s.title}</h3>
            <p>{s.body}</p>
            {i === STEPS.length - 1 && (
              <button type="button" className="pill spark" onClick={onTry}>Search cases <span className="ar" /></button>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

import { useEffect, useRef } from "react";

/** Observe a horizontal line in the viewport, even when the viewport changes shape. */
export function observeLine(elements: Element[], height: () => number, callback: IntersectionObserverCallback) {
  let observer: IntersectionObserver | undefined;
  function update() {
    observer?.disconnect();
    const y = Math.round(height());
    observer = new IntersectionObserver(callback, {
      rootMargin: `-${y}px 0px -${Math.max(0, innerHeight - y - 1)}px 0px`,
    });
    elements.forEach((el) => observer!.observe(el));
  }
  update();
  window.addEventListener("resize", update);
  return () => {
    observer?.disconnect();
    window.removeEventListener("resize", update);
  };
}

/** Coalesce high-frequency pointer samples into one visual update per frame. */
export function usePointerFrame(draw: (el: HTMLElement, x: number, y: number, bounds: DOMRect) => void) {
  const frame = useRef(0);
  function cancel() {
    cancelAnimationFrame(frame.current);
    frame.current = 0;
  }
  useEffect(() => cancel, []);
  function move({ currentTarget, clientX, clientY }: React.PointerEvent<HTMLElement>) {
    cancel();
    frame.current = requestAnimationFrame(() => {
      const r = currentTarget.getBoundingClientRect();
      draw(currentTarget, (clientX - r.left) / r.width, (clientY - r.top) / r.height, r);
    });
  }
  return { move, cancel };
}

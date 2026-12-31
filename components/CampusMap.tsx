"use client";

import { useEffect, useRef, useState } from "react";
import type { CampusData, XY } from "../lib/campus-map";
import type { CampusMapOptions, createCampus } from "../lib/campus-scene";
import { campusBytes } from "../lib/campus-assets";
import { Icon } from "./Icons";

type Scene = Awaited<ReturnType<typeof createCampus>>;
interface Props {
  onMap: (data: CampusData) => void;
  trip: string[];
  focus: string;
  route: XY[];
  counts: Record<string, number>;
  onPick: (id: string) => void;
  defaultNight?: boolean;
  defaultFlat?: boolean;
  mapOpts?: CampusMapOptions;
}

/** The 3D campus. Every place in it can also be picked with the buttons beside it. */
export function CampusMap({ onMap, trip, focus, route, counts, onPick, defaultNight, defaultFlat, mapOpts }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene | null>(null);
  const pick = useRef(onPick);
  const optsRef = useRef(mapOpts);
  const initialView = useRef({ defaultNight, defaultFlat });
  const [state, setState] = useState<"wait" | "on" | "off">("wait");
  const [night, setNight] = useState(Boolean(defaultNight));
  const [flat, setFlat] = useState(Boolean(defaultFlat));
  const [big, setBig] = useState(false);
  const [info, setInfo] = useState(false);

  useEffect(() => { pick.current = onPick; }, [onPick]);
  useEffect(() => { optsRef.current = mapOpts; }, [mapOpts]);
  useEffect(() => { if (defaultNight !== undefined) setNight(defaultNight); }, [defaultNight]);
  useEffect(() => { if (defaultFlat !== undefined) { setFlat(defaultFlat); scene.current?.setTop(defaultFlat); } }, [defaultFlat]);

  // The model loads only when the visitor gets near it
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const controller = new AbortController();
    const { signal } = controller;
    let visible = false;
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      scene.current?.show(visible);
    });
    // WebGL context creation and the first shadow pass can block a fast swipe.
    // Start the downloads immediately, then build once the visitor slows near the map.
    let build: (() => Promise<void>) | undefined;
    let frame = 0, near = false;
    function prepare() {
      if (!near || !build || frame || signal.aborted) return;
      const y = window.scrollY, start = performance.now();
      frame = requestAnimationFrame(function check(now) {
        if (now - start < 64) { frame = requestAnimationFrame(check); return; }
        frame = 0;
        if (!near || !build || signal.aborted) return;
        if (Math.abs(window.scrollY - y) > (now - start) * 0.5) return prepare();
        const startScene = build;
        build = undefined;
        preload.disconnect();
        startScene().catch(() => { if (!signal.aborted) setState("off"); });
      });
    }
    let loading = false;
    const preload = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      if (!near) return;
      if (loading) return prepare();
      loading = true;
      // Load routing, geometry and renderer in parallel. Routes work even without WebGL.
      const data = campusBytes("map.json", signal).then((bytes) => {
        const map: CampusData = JSON.parse(new TextDecoder().decode(bytes));
        if (!signal.aborted) onMap(map);
        return map;
      });
      Promise.all([import("../lib/campus-scene"), data, campusBytes("campus.glb", signal)])
        .then(([module, map, model]) => {
          if (signal.aborted) return;
          build = async () => {
            const instance = await module.createCampus(el, map, model, (id) => pick.current(id), optsRef.current);
            if (signal.aborted) return instance.dispose();
            scene.current = instance;
            if (initialView.current.defaultNight) instance.setNight(true);
            if (initialView.current.defaultFlat) instance.setTop(true);
            instance.show(visible);
            setState("on");
          };
          prepare();
        })
        .catch(() => { if (!signal.aborted) setState("off"); });
    }, { rootMargin: window.innerWidth <= 760 ? "380px 0px" : "1200px 0px" });
    preload.observe(el);
    visibility.observe(el);
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      preload.disconnect();
      visibility.disconnect();
      scene.current?.dispose();
      scene.current = null;
    };
  }, [onMap]);

  useEffect(() => { scene.current?.setTrip(trip, focus, route); }, [trip, focus, route, state]);
  useEffect(() => { scene.current?.setCounts(counts); }, [counts, state]);
  useEffect(() => { scene.current?.setNight(night); }, [night, state]);
  useEffect(() => {
    if (mapOpts) scene.current?.setVisuals(mapOpts);
  }, [mapOpts, state]);
  const hasOptions = Boolean(mapOpts);
  const { hiddenIds, placeTransforms, customObjects } = mapOpts ?? {};
  useEffect(() => {
    if (!hasOptions) return;
    scene.current?.setSceneEdits({ hiddenIds, placeTransforms, customObjects });
  }, [hasOptions, hiddenIds, placeTransforms, customObjects, state]);
  useEffect(() => {
    if (!big) return;
    document.body.classList.add("locked");
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setBig(false); };
    window.addEventListener("keydown", key);
    return () => { document.body.classList.remove("locked"); window.removeEventListener("keydown", key); };
  }, [big]);

  return (
    <div ref={box} className={`cm ${big ? "big-map" : ""} ${night ? "night" : ""}`}>
      <div ref={stage} className="cm-stage" />
      {state !== "on" && <p className="cm-wait" role="status">{state === "wait" ? "Building the campus" : "The 3D map can’t run on this device. The buttons still work."}</p>}
      {state === "on" && (
        <div className="cm-tools" role="group" aria-label="Map view">
          <button aria-label="Zoom in" onClick={() => scene.current?.zoom(0.7)}><Icon name="plus" /></button>
          <button aria-label="Zoom out" onClick={() => scene.current?.zoom(1.4)}><Icon name="minus" /></button>
          <button aria-pressed={flat} onClick={() => { scene.current?.setTop(!flat); setFlat(!flat); }}>Top</button>
          <button aria-pressed={night} onClick={() => setNight(!night)}>Night</button>
          <button onClick={() => { setFlat(false); scene.current?.home(); }}>Reset</button>
          <button aria-pressed={big} onClick={() => setBig(!big)}>{big ? "Close" : "Full screen"}</button>
        </div>
      )}
      <div className="cm-credit">
        {info && <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors, Overture Maps, Meta and WRI tree heights</a>}
        <button aria-label="Map credits" aria-expanded={info} onClick={() => setInfo(!info)}><span>i</span></button>
      </div>
    </div>
  );
}

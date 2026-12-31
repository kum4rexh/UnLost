"use client";

import Image from "next/image";
import { useCallback, useMemo, useState } from "react";
import type { CampusItem } from "../lib/campus";
import { GROUPS, routeZones, walk, type CampusData, type XY } from "../lib/campus-map";
import { resolvePlaces } from "../lib/config-shared";
import { useApp } from "./app-context";
import { CampusMap } from "./CampusMap";
import { artSrc } from "./ItemArt";

const SHOWN = 5;

/** Tap the places you went and see what was found along the way. */
export function Retrace({ items, onOpen, onLost }: { items: CampusItem[]; onOpen: (i: CampusItem) => void; onLost: () => void }) {
  const { config } = useApp();
  const s = config.settings;
  const places = useMemo(() => resolvePlaces(s), [s]);
  const mapOpts = useMemo(
    () => ({
      showLabels: s.mapShowLabels,
      showAreas: s.mapShowAreas,
      sunIntensity: s.mapSunIntensity,
      markerColor: s.mapMarkerColor,
      places,
      hiddenIds: s.mapHiddenPlaces,
      placeTransforms: s.mapPlaceTransforms,
      customObjects: s.mapCustomObjects,
    }),
    [
      s.mapShowLabels,
      s.mapShowAreas,
      s.mapSunIntensity,
      s.mapMarkerColor,
      places,
      s.mapHiddenPlaces,
      s.mapPlaceTransforms,
      s.mapCustomObjects,
    ]
  );
  const placeById = useCallback((id: string) => places.find((p) => p.id === id), [places]);

  const [expanded, setExpanded] = useState(false);
  const [map, setMap] = useState<CampusData | null>(null);
  const [trip, setTrip] = useState<string[]>([]);
  const [focus, setFocus] = useState("");
  const [group, setGroup] = useState<string>("study");

  const go = (id: string) => {
    const leaving = trip.includes(id);
    const next = leaving ? trip.filter((x) => x !== id) : [...trip, id];
    setExpanded(false);
    setTrip(next);
    setFocus(leaving ? next.at(-1) ?? "" : id);
    if (!leaving) setGroup(placeById(id)?.group ?? group);
  };

  const found = useMemo(() => items.filter((i) => i.kind === "Found" && i.status !== "Returned"), [items]);
  // One badge per zone, on the first building listed for it
  const counts = useMemo(() => {
    const badges: Record<string, number> = {};
    const seen = new Set<string>();
    for (const place of places) {
      if (seen.has(place.zone)) continue;
      seen.add(place.zone);
      badges[place.id] = found.filter(item => item.zone === place.zone || item.zones.includes(place.zone)).length;
    }
    return badges;
  }, [found, places]);
  const { route, metres } = useMemo(() => {
    const legs = map ? trip.slice(1).map((id, i) => walk(map, trip[i], id)) : [];
    return { route: legs.flatMap((l) => l.points) as XY[], metres: legs.reduce((n, l) => n + l.metres, 0) };
  }, [map, trip]);
  const zones = useMemo(() => routeZones(map, trip, route), [map, trip, route]);
  const hits = trip.length ? found.filter(item => zones.has(item.zone) || item.zones.some(zone => zones.has(zone))) : found;
  const here = placeById(focus);

  return (
    <section id="retrace" aria-label="Retrace your day">
      <div className="shell">
        <div className="rt-head">
          <h2 className="big">Retrace<br />your day</h2>
          <p>Lost something and not sure where? Tap the buildings you went to, in order. We’ll trace your walk and show what was found along the way.</p>
        </div>
        <div className="rt-grid">
          <CampusMap
            onMap={setMap}
            trip={trip}
            focus={focus}
            route={route}
            counts={counts}
            onPick={go}
            defaultNight={s.mapDefaultNight}
            defaultFlat={s.mapDefaultFlat}
            mapOpts={mapOpts}
          />
          <div className="rt-side">
            <div className="rt-groups" role="group" aria-label="Kind of place">
              {GROUPS.map((g) => <button key={g.id} aria-pressed={group === g.id} onClick={() => setGroup(g.id)}>{g.label}</button>)}
            </div>
            <div className="rt-places" role="group" aria-label="Places you went">
              {places.filter((p) => p.group === group).map((p) => <button key={p.id} aria-pressed={trip.includes(p.id)} onClick={() => go(p.id)}>{p.label}</button>)}
            </div>
            {here && (
              <div className="rt-here">
                <p><b>{here.label}</b>{here.note}</p>
                {metres > 0 && <p>About {Math.round(metres / 10) * 10} m on foot, {Math.max(1, Math.round(metres / 80))} min</p>}
                <button className="link" onClick={() => { setExpanded(false); setTrip([]); setFocus(""); }}>Start again</button>
              </div>
            )}
            <h3 aria-live="polite">{!trip.length ? "Where were you first?" : hits.length ? `${hits.length} found ${trip.length > 1 ? "on your route" : "here"}` : "Nothing found there yet"}</h3>
            {trip.length > 0 && !hits.length ? (
              <div className="rt-none"><p>Post it as lost and we’ll alert you when something like it turns up.</p><button className="pill spark" onClick={onLost}>Report it lost <span className="ar" /></button></div>
            ) : (
              <ul className="rt-finds">
                {hits.slice(0, expanded ? hits.length : SHOWN).map((i) => (
                  <li key={i.id}>
                    <button onClick={() => onOpen(i)}>
                      {artSrc(i.category, i.photo) ? <Image unoptimized width={54} height={54} src={artSrc(i.category, i.photo)!} alt="" loading="lazy" /> : <i />}
                      <span><b>{i.title}</b>{i.place}, {i.timeApprox}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {hits.length > SHOWN && <button className="link" onClick={() => setExpanded(!expanded)}>{expanded ? "Show fewer" : "Show all matches"}</button>}
          </div>
        </div>
      </div>
    </section>
  );
}

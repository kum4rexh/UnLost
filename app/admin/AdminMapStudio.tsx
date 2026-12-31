"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { CampusMap } from "../../components/CampusMap";
import { GROUPS, PLACES, type CampusData, type Place } from "../../lib/campus-map";
import {
  PLACE_GROUPS,
  resolvePlaces,
  slugId,
  type AppSettings,
  type CustomMapObject,
  type CustomObjectKind,
  type PlaceOverride,
  type PlaceTransform,
  type ZoneDef,
} from "../../lib/config-shared";

interface Props {
  settings: AppSettings;
  zones: ZoneDef[];
  onSave: (patch: Partial<AppSettings>, message?: string) => Promise<void>;
  busy: boolean;
  onDirtyChange?: (dirty: boolean, saveFn: () => Promise<void>) => void;
}

const OBJECT_KINDS: { id: CustomObjectKind; label: string; w: number; h: number; d: number; color: string }[] = [
  { id: "building", label: "Building", w: 26, h: 18, d: 20, color: "#d8cbb8" },
  { id: "dome", label: "Dome Hall", w: 24, h: 20, d: 24, color: "#e8ded0" },
  { id: "kiosk", label: "Kiosk", w: 14, h: 12, d: 14, color: "#efece4" },
  { id: "tree", label: "Tree", w: 14, h: 16, d: 14, color: "#3f7a3c" },
  { id: "lamp", label: "Street Lamp", w: 4, h: 15, d: 4, color: "#ffd58a" },
  { id: "bench", label: "Bench", w: 12, h: 4, d: 6, color: "#8d6e63" },
  { id: "pin", label: "Beacon Pin", w: 10, h: 14, d: 10, color: "#ff4f24" },
];

export function AdminMapStudio({ settings, zones, onSave, busy, onDirtyChange }: Props) {
  const [mapData, setMapData] = useState<CampusData | null>(null);
  const [selectedId, setSelectedId] = useState<string>("library");
  const [dirty, setDirty] = useState(false);

  // Local live-editable drafts (synced straight into the 3D scene at 60 FPS before saving live!)
  const [defaultNight, setDefaultNight] = useState(settings.mapDefaultNight);
  const [defaultFlat, setDefaultFlat] = useState(settings.mapDefaultFlat);
  const [showLabels, setShowLabels] = useState(settings.mapShowLabels);
  const [showAreas, setShowAreas] = useState(settings.mapShowAreas);
  const [sunIntensity, setSunIntensity] = useState(settings.mapSunIntensity);
  const [markerColor, setMarkerColor] = useState(settings.mapMarkerColor);
  const [hiddenPlaces, setHiddenPlaces] = useState<string[]>(settings.mapHiddenPlaces);
  const [overrides, setOverrides] = useState<Record<string, PlaceOverride>>(settings.mapPlaceOverrides);
  const [transforms, setTransforms] = useState<Record<string, PlaceTransform>>(settings.mapPlaceTransforms ?? {});
  const [objects, setObjects] = useState<CustomMapObject[]>(settings.mapCustomObjects ?? []);

  // Reset the draft on a new settings snapshot without remounting the map.
  const [draftSource, setDraftSource] = useState(settings);
  if (draftSource !== settings) {
    setDraftSource(settings);
    setDefaultNight(settings.mapDefaultNight);
    setDefaultFlat(settings.mapDefaultFlat);
    setShowLabels(settings.mapShowLabels);
    setShowAreas(settings.mapShowAreas);
    setSunIntensity(settings.mapSunIntensity);
    setMarkerColor(settings.mapMarkerColor);
    setHiddenPlaces(settings.mapHiddenPlaces);
    setOverrides(settings.mapPlaceOverrides);
    setTransforms(settings.mapPlaceTransforms ?? {});
    setObjects(settings.mapCustomObjects ?? []);
    setDirty(false);
  }

  const draftSettings = useMemo<AppSettings>(
    () => ({
      ...settings,
      mapDefaultNight: defaultNight,
      mapDefaultFlat: defaultFlat,
      mapShowLabels: showLabels,
      mapShowAreas: showAreas,
      mapSunIntensity: sunIntensity,
      mapMarkerColor: markerColor,
      mapHiddenPlaces: hiddenPlaces,
      mapPlaceOverrides: overrides,
      mapPlaceTransforms: transforms,
      mapCustomObjects: objects,
    }),
    [settings, defaultNight, defaultFlat, showLabels, showAreas, sunIntensity, markerColor, hiddenPlaces, overrides, transforms, objects]
  );

  const livePlaces = useMemo(() => resolvePlaces(draftSettings), [draftSettings]);
  const mapOpts = useMemo(
    () => ({
      showLabels,
      showAreas,
      sunIntensity,
      markerColor,
      places: livePlaces,
      hiddenIds: hiddenPlaces,
      placeTransforms: transforms,
      customObjects: objects,
    }),
    [showLabels, showAreas, sunIntensity, markerColor, livePlaces, hiddenPlaces, transforms, objects]
  );

  const handleMap = useCallback((d: CampusData) => setMapData(d), []);
  const handlePick = useCallback((id: string) => {
    if (id) setSelectedId(id);
  }, []);

  const hiddenSet = useMemo(() => new Set(hiddenPlaces), [hiddenPlaces]);
  const selectedBuiltin = PLACES.find((p) => p.id === selectedId);
  const selectedObj = objects.find((o) => o.id === selectedId);
  const selectedOv = selectedBuiltin ? overrides[selectedBuiltin.id] : undefined;
  const selectedTr = selectedBuiltin ? (transforms[selectedBuiltin.id] ?? {}) : {};

  const updateTransform = (id: string, patch: Partial<PlaceTransform>) => {
    setTransforms((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? {}), ...patch },
    }));
    setDirty(true);
  };

  const resetTransform = (id: string) => {
    setTransforms((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setDirty(true);
  };

  const updateOverride = (id: string, patch: Partial<PlaceOverride>) => {
    setOverrides((prev) => ({
      ...prev,
      [id]: { ...(prev[id] ?? {}), ...patch },
    }));
    setDirty(true);
  };

  const toggleHidden = (id: string) => {
    setHiddenPlaces((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    setDirty(true);
  };

  const addObject = (kind: CustomObjectKind, timestamp: number) => {
    const meta = OBJECT_KINDS.find((k) => k.id === kind) ?? OBJECT_KINDS[0];
    const center = mapData?.places.library?.at ?? [180, 60];
    const jitter = (objects.length % 5) * 14 - 28;
    const id = `obj-${kind}-${slugId(timestamp.toString(36))}`;
    const next: CustomMapObject = {
      id,
      kind,
      label: `New ${meta.label}`,
      note: "",
      zone: "academic",
      group: "more",
      x: Math.round(center[0] + jitter + 40),
      y: 0,
      z: Math.round(center[1] + jitter),
      w: meta.w,
      h: meta.h,
      d: meta.d,
      rotY: 0,
      scale: 1,
      color: meta.color,
    };
    setObjects((prev) => [...prev, next]);
    setSelectedId(id);
    setDirty(true);
  };

  const updateObject = (id: string, patch: Partial<CustomMapObject>) => {
    setObjects((prev) => prev.map((o) => (o.id === id ? { ...o, ...patch } : o)));
    setDirty(true);
  };

  const deleteObject = (id: string) => {
    setObjects((prev) => prev.filter((o) => o.id !== id));
    if (selectedId === id) setSelectedId("library");
    setDirty(true);
  };

  const saveAll = useCallback(async () => {
    await onSave(
      {
        mapDefaultNight: defaultNight,
        mapDefaultFlat: defaultFlat,
        mapShowLabels: showLabels,
        mapShowAreas: showAreas,
        mapSunIntensity: sunIntensity,
        mapMarkerColor: markerColor,
        mapHiddenPlaces: hiddenPlaces,
        mapPlaceOverrides: overrides,
        mapPlaceTransforms: transforms,
        mapCustomObjects: objects,
      },
      "3D campus map changes deployed live"
    );
    setDirty(false);
  }, [onSave, defaultNight, defaultFlat, showLabels, showAreas, sunIntensity, markerColor, hiddenPlaces, overrides, transforms, objects]);

  useEffect(() => {
    onDirtyChange?.(dirty, saveAll);
  }, [dirty, saveAll, onDirtyChange]);

  const resetAllMap = async () => {
    await onSave(
      {
        mapDefaultNight: false,
        mapDefaultFlat: false,
        mapShowLabels: true,
        mapShowAreas: true,
        mapSunIntensity: 3.6,
        mapMarkerColor: "#ff6a3d",
        mapHiddenPlaces: [],
        mapPlaceOverrides: {},
        mapPlaceTransforms: {},
        mapCustomObjects: [],
      },
      "3D campus map reset to original defaults"
    );
    setDirty(false);
  };

  return (
    <div style={{ display: "grid", gap: 18 }}>
      {/* Top Map Reset Controls */}
      <div className="adm-savebar">
        <div className="adm-row">
          <span className={`adm-dot ${dirty ? "warn" : ""}`} />
          <span style={{ fontSize: 13.5, color: "#dce5e5" }}>
            {dirty
              ? "Unsaved 3D map edits — previewing live below."
              : "Click any building in 3D to relocate, resize, rotate, edit details, or hide."}
          </span>
        </div>
        <div className="adm-row">
          <button className="adm-btn danger" disabled={busy} onClick={() => void resetAllMap()}>Reset map</button>
          {dirty && (
            <button className="adm-btn primary" disabled={busy} onClick={() => void saveAll()}>
              {busy ? "Deploying…" : "Save & deploy live"}
            </button>
          )}
        </div>
      </div>

      {/* Main 3D Map + Live Inspector Split */}
      <div className="adm-map-studio">
        <div className="adm-map-stage">
          <CampusMap
            onMap={handleMap}
            trip={selectedId && !selectedObj ? [selectedId] : []}
            focus={selectedId}
            route={[]}
            counts={{}}
            onPick={handlePick}
            defaultNight={defaultNight}
            defaultFlat={defaultFlat}
            mapOpts={mapOpts}
          />
        </div>

        <aside className="adm-card">
          <div className="adm-card-head">
            <h2>{selectedObj ? "Edit 3D Component" : selectedBuiltin ? "Edit Building" : "Inspector"}</h2>
            <p className="sub">
              {selectedObj
                ? `Custom ${selectedObj.kind} · ID: ${selectedObj.id}`
                : selectedBuiltin
                ? `Built-in · ID: ${selectedBuiltin.id}`
                : "Click any building or object on the 3D map."}
            </p>
          </div>

          {selectedBuiltin && (
            <div style={{ display: "grid", gap: 12 }}>
              <label className="adm-field">
                Label
                <input
                  value={selectedOv?.label ?? selectedBuiltin.label}
                  onChange={(e) => updateOverride(selectedBuiltin.id, { label: e.target.value })}
                />
              </label>
              <div className="adm-two">
                <label className="adm-field">
                  Group
                  <select
                    value={selectedOv?.group ?? selectedBuiltin.group}
                    onChange={(e) => updateOverride(selectedBuiltin.id, { group: e.target.value as Place["group"] })}
                  >
                    {GROUPS.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}
                  </select>
                </label>
                <label className="adm-field">
                  Linked zone
                  <select
                    value={selectedOv?.zone ?? selectedBuiltin.zone}
                    onChange={(e) => updateOverride(selectedBuiltin.id, { zone: e.target.value })}
                  >
                    {zones.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
                  </select>
                </label>
              </div>
              <label className="adm-field">
                Description / details
                <textarea
                  rows={2}
                  value={selectedOv?.note ?? selectedBuiltin.note}
                  onChange={(e) => updateOverride(selectedBuiltin.id, { note: e.target.value })}
                />
              </label>

              <div className="adm-subhead">Move, Resize & Rotate (Live 3D)</div>
              <label className="adm-field">
                Move East/West X ({selectedTr.dx ?? 0}m)
                <input type="range" min={-200} max={200} step={1} value={selectedTr.dx ?? 0} onChange={(e) => updateTransform(selectedBuiltin.id, { dx: Number(e.target.value) })} />
              </label>
              <label className="adm-field">
                Move North/South Z ({selectedTr.dz ?? 0}m)
                <input type="range" min={-200} max={200} step={1} value={selectedTr.dz ?? 0} onChange={(e) => updateTransform(selectedBuiltin.id, { dz: Number(e.target.value) })} />
              </label>
              <label className="adm-field">
                Elevation Y ({selectedTr.dy ?? 0}m)
                <input type="range" min={-15} max={50} step={0.5} value={selectedTr.dy ?? 0} onChange={(e) => updateTransform(selectedBuiltin.id, { dy: Number(e.target.value) })} />
              </label>
              <label className="adm-field">
                Resize Scale ({(selectedTr.scale ?? 1).toFixed(2)}×)
                <input type="range" min={0.3} max={2.6} step={0.05} value={selectedTr.scale ?? 1} onChange={(e) => updateTransform(selectedBuiltin.id, { scale: Number(e.target.value) })} />
              </label>
              <label className="adm-field">
                Rotate Y ({selectedTr.rotY ?? 0}°)
                <input type="range" min={-180} max={180} step={1} value={selectedTr.rotY ?? 0} onChange={(e) => updateTransform(selectedBuiltin.id, { rotY: Number(e.target.value) })} />
              </label>

              <div className="adm-row">
                <button className="adm-btn" onClick={() => resetTransform(selectedBuiltin.id)}>Reset position</button>
                <button
                  className={`adm-btn ${hiddenSet.has(selectedBuiltin.id) ? "primary" : "danger"}`}
                  onClick={() => toggleHidden(selectedBuiltin.id)}
                >
                  {hiddenSet.has(selectedBuiltin.id) ? "Restore building" : "Hide / remove"}
                </button>
              </div>
            </div>
          )}

          {selectedObj && (
            <div style={{ display: "grid", gap: 12 }}>
              <div className="adm-two">
                <label className="adm-field">
                  Label
                  <input value={selectedObj.label} onChange={(e) => updateObject(selectedObj.id, { label: e.target.value })} />
                </label>
                <label className="adm-field">
                  Type
                  <select value={selectedObj.kind} onChange={(e) => updateObject(selectedObj.id, { kind: e.target.value as CustomObjectKind })}>
                    {OBJECT_KINDS.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
                  </select>
                </label>
              </div>
              <div className="adm-two">
                <label className="adm-field">
                  Group
                  <select value={selectedObj.group} onChange={(e) => updateObject(selectedObj.id, { group: e.target.value as Place["group"] })}>
                    {PLACE_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
                  </select>
                </label>
                <label className="adm-field">
                  Linked zone
                  <select value={selectedObj.zone} onChange={(e) => updateObject(selectedObj.id, { zone: e.target.value })}>
                    {zones.map((z) => <option key={z.id} value={z.id}>{z.label}</option>)}
                  </select>
                </label>
              </div>
              <label className="adm-field">
                Description / details
                <textarea rows={2} value={selectedObj.note} onChange={(e) => updateObject(selectedObj.id, { note: e.target.value })} />
              </label>

              <div className="adm-two">
                <label className="adm-field">X ({selectedObj.x})<input type="number" value={selectedObj.x} onChange={(e) => updateObject(selectedObj.id, { x: Number(e.target.value) })} /></label>
                <label className="adm-field">Z ({selectedObj.z})<input type="number" value={selectedObj.z} onChange={(e) => updateObject(selectedObj.id, { z: Number(e.target.value) })} /></label>
              </div>
              <label className="adm-field">
                Move X ({selectedObj.x})
                <input type="range" min={-200} max={900} step={2} value={selectedObj.x} onChange={(e) => updateObject(selectedObj.id, { x: Number(e.target.value) })} />
              </label>
              <label className="adm-field">
                Move Z ({selectedObj.z})
                <input type="range" min={-350} max={550} step={2} value={selectedObj.z} onChange={(e) => updateObject(selectedObj.id, { z: Number(e.target.value) })} />
              </label>
              <label className="adm-field">
                Elevation Y ({selectedObj.y})
                <input type="range" min={-10} max={60} step={0.5} value={selectedObj.y} onChange={(e) => updateObject(selectedObj.id, { y: Number(e.target.value) })} />
              </label>
              <div className="adm-two">
                <label className="adm-field">Width<input type="number" min={2} max={160} value={selectedObj.w} onChange={(e) => updateObject(selectedObj.id, { w: Number(e.target.value) })} /></label>
                <label className="adm-field">Height<input type="number" min={2} max={120} value={selectedObj.h} onChange={(e) => updateObject(selectedObj.id, { h: Number(e.target.value) })} /></label>
                <label className="adm-field">Depth<input type="number" min={2} max={160} value={selectedObj.d} onChange={(e) => updateObject(selectedObj.id, { d: Number(e.target.value) })} /></label>
              </div>
              <label className="adm-field">
                Scale ({selectedObj.scale.toFixed(2)}×)
                <input type="range" min={0.3} max={3.5} step={0.05} value={selectedObj.scale} onChange={(e) => updateObject(selectedObj.id, { scale: Number(e.target.value) })} />
              </label>
              <label className="adm-field">
                Rotate Y ({selectedObj.rotY}°)
                <input type="range" min={-180} max={180} step={1} value={selectedObj.rotY} onChange={(e) => updateObject(selectedObj.id, { rotY: Number(e.target.value) })} />
              </label>
              <label className="adm-field">
                Color
                <div className="adm-row">
                  <input type="color" value={selectedObj.color} onChange={(e) => updateObject(selectedObj.id, { color: e.target.value })} style={{ width: 48, height: 38, padding: 2, borderRadius: 10, border: "1px solid rgba(239,236,228,0.2)", background: "#040e12" }} />
                  <input value={selectedObj.color} onChange={(e) => updateObject(selectedObj.id, { color: e.target.value })} style={{ flex: 1 }} />
                </div>
              </label>
              <button className="adm-btn danger" onClick={() => deleteObject(selectedObj.id)}>Delete component</button>
            </div>
          )}
        </aside>
      </div>

      {/* Add New 3D Components & Scene Atmosphere */}
      <div className="adm-grid">
        <section className="adm-card">
          <div className="adm-card-head">
            <h2>Add New 3D Components</h2>
            <p className="sub">Drop new buildings, domes, kiosks, trees, street lamps, benches, or beacon pins directly onto the live 3D campus map.</p>
          </div>
          <div className="adm-row">
            {OBJECT_KINDS.map((k) => (
              <button key={k.id} className="adm-btn" onClick={() => addObject(k.id, Date.now())}>
                + {k.label}
              </button>
            ))}
          </div>
          {objects.length > 0 && (
            <ul className="adm-list">
              {objects.map((o) => (
                <li key={o.id} className="adm-item">
                  <div className="adm-item-meta">
                    <b>{o.label} <code style={{ fontSize: 11 }}>{o.kind}</code></b>
                    <small>({o.x}, {o.y}, {o.z}) · {o.scale.toFixed(2)}× · {o.rotY}°</small>
                  </div>
                  <div className="adm-row">
                    <button className="adm-btn" onClick={() => setSelectedId(o.id)}>Select</button>
                    <button className="adm-btn danger" onClick={() => deleteObject(o.id)}>Delete</button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="adm-card">
          <div className="adm-card-head">
            <h2>3D Map Atmosphere & Defaults</h2>
            <p className="sub">Applies immediately to the live map preview above and to every visitor after saving.</p>
          </div>
          <label className="adm-toggle">
            <div><b>Default Night Mode</b><span>Open the 3D map under night lighting with lamps on</span></div>
            <input type="checkbox" checked={defaultNight} onChange={(e) => { setDefaultNight(e.target.checked); setDirty(true); }} />
          </label>
          <label className="adm-toggle">
            <div><b>Default Top-Down View</b><span>Start in overhead perspective instead of angled 3D</span></div>
            <input type="checkbox" checked={defaultFlat} onChange={(e) => { setDefaultFlat(e.target.checked); setDirty(true); }} />
          </label>
          <label className="adm-toggle">
            <div><b>Show Building Labels</b><span>Display floating pills over buildings</span></div>
            <input type="checkbox" checked={showLabels} onChange={(e) => { setShowLabels(e.target.checked); setDirty(true); }} />
          </label>
          <label className="adm-toggle">
            <div><b>Show Area Titles</b><span>Display Campus 1 / Campus 2 ground labels</span></div>
            <input type="checkbox" checked={showAreas} onChange={(e) => { setShowAreas(e.target.checked); setDirty(true); }} />
          </label>
          <div className="adm-two">
            <label className="adm-field">
              Sun intensity ({sunIntensity.toFixed(1)})
              <input type="range" min={0.8} max={7} step={0.1} value={sunIntensity} onChange={(e) => { setSunIntensity(Number(e.target.value)); setDirty(true); }} />
            </label>
            <label className="adm-field">
              Highlight & route color
              <div className="adm-row">
                <input type="color" value={markerColor} onChange={(e) => { setMarkerColor(e.target.value); setDirty(true); }} style={{ width: 48, height: 38, padding: 2, borderRadius: 10, border: "1px solid rgba(239,236,228,0.2)", background: "#040e12" }} />
                <input value={markerColor} onChange={(e) => { setMarkerColor(e.target.value); setDirty(true); }} style={{ flex: 1 }} />
              </div>
            </label>
          </div>
        </section>
      </div>

      {/* Built-in Buildings Directory */}
      <section className="adm-card">
        <div className="adm-card-head">
          <h2>All Campus Buildings ({PLACES.length})</h2>
          <p className="sub">Select any building to jump into its 3D transform inspector, or quickly hide/restore it.</p>
        </div>
        <div className="adm-scroll">
          <table className="adm-table">
            <thead>
              <tr><th>ID</th><th>Label</th><th>Transform</th><th>State</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {PLACES.map((p) => {
                const ov = overrides[p.id];
                const tr = transforms[p.id];
                const isHidden = hiddenSet.has(p.id);
                const moved = Boolean(tr && ((tr.dx ?? 0) || (tr.dy ?? 0) || (tr.dz ?? 0) || (tr.scale ?? 1) !== 1 || (tr.rotY ?? 0)));
                return (
                  <tr key={p.id}>
                    <td><code>{p.id}</code></td>
                    <td>
                      <b>{ov?.label ?? p.label}</b>
                      {ov && <div style={{ fontSize: 11, color: "#ffbf60" }}>Renamed / edited</div>}
                    </td>
                    <td>{moved ? `X${tr.dx ?? 0} Z${tr.dz ?? 0} · ${(tr.scale ?? 1).toFixed(2)}× · ${tr.rotY ?? 0}°` : "Default"}</td>
                    <td><span className={`adm-pill ${isHidden ? "off" : "on"}`}>{isHidden ? "Hidden" : "Visible"}</span></td>
                    <td>
                      <div className="adm-row">
                        <button className={`adm-btn ${selectedId === p.id ? "primary" : ""}`} onClick={() => setSelectedId(p.id)}>Edit 3D</button>
                        <button className={`adm-btn ${isHidden ? "" : "danger"}`} onClick={() => toggleHidden(p.id)}>
                          {isHidden ? "Restore" : "Hide"}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

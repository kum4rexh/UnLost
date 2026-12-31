/** Places on the 3D campus. Shapes and paths come from OpenStreetMap; names from the institute's own campus model. */
export const GROUPS = [
  { id: "study", label: "Study" },
  { id: "stay", label: "Hostels" },
  { id: "play", label: "Sports" },
  { id: "homes", label: "Residences" },
  { id: "more", label: "Everything else" },
] as const;

export interface Place {
  id: string;
  label: string;
  group: (typeof GROUPS)[number]["id"];
  note: string;
  /** Where finds here are filed. Must be an id in ZONES. */
  zone: string;
  /** Small buildings are only labelled up close */
  minor?: boolean;
}

export const PLACES: Place[] = [
  { id: "library", label: "Central Library", group: "study", zone: "library", note: "The Learning Resource Centre, under the red dome." },
  { id: "a-block", label: "A Block", group: "study", zone: "academic", note: "Academic block by the lecture theatres." },
  { id: "lt1", label: "Lecture Theatre I", group: "study", zone: "academic", note: "Between the library square and the academic blocks." },
  { id: "lt2", label: "Lecture Theatre II", group: "study", zone: "academic", note: "At the far end of the academic courtyard." },
  { id: "hub", label: "Computational Hub", group: "study", zone: "academic", minor: true, note: "Academic block on the garden side." },
  { id: "west-mid", label: "West Block, middle", group: "study", zone: "academic", minor: true, note: "Department block on the garden side." },
  { id: "west-south", label: "West Block, library end", group: "study", zone: "academic", minor: true, note: "Department block on the garden side." },
  { id: "east-mid", label: "East Block, middle", group: "study", zone: "academic", minor: true, note: "Department block on the main road side." },
  { id: "east-north", label: "East Block, far end", group: "study", zone: "academic", minor: true, note: "Department block on the main road side." },
  { id: "aravali", label: "Aravali Hostel", group: "stay", zone: "aravali", note: "Boys’ hostel 1, beside the cricket ground." },
  { id: "nilgiri", label: "Nilgiri Hostel", group: "stay", zone: "nilgiri", note: "Boys’ hostel 2, across from the round garden." },
  { id: "shivalik", label: "Shivalik Hostel", group: "stay", zone: "shivalik", note: "Boys’ hostel 3, between Aravali and Nilgiri." },
  { id: "bh4", label: "BH4 Hostel", group: "stay", zone: "bh4", note: "Boys’ hostel 4, Satpura–Srisailam, beside Nilgiri." },
  { id: "gangotri", label: "Gangotri Hostel", group: "stay", zone: "gangotri", note: "Girls’ hostel." },
  { id: "ivh", label: "International Visitors’ Hostel", group: "stay", zone: "ivh", note: "Hostel building gate. Enter through the IVH main gate and follow the curved drive through the park. There’s no entrance on the Sports Complex road." },
  { id: "ivh-gate", label: "IVH Main Gate", group: "stay", zone: "ivh", note: "Outer gate of the hostel grounds. The building gate is about 44 m along the curved drive through the park." },
  { id: "pocketb", label: "Pocket B Hostel", zone: "pocketb", group: "stay", minor: true, note: "Campus 2, across the road." },
  { id: "sports", label: "Sports Complex", group: "play", zone: "sports", note: "Pool, gym, badminton, squash and table tennis." },
  { id: "theatre", label: "Open Air Theatre", group: "play", zone: "theatre", note: "Curved steps facing the stage." },
  { id: "director", label: "Director’s Residence", zone: "director", group: "homes", note: "Private home with a walled garden, across the lane from Gangotri Hostel." },
  { id: "faculty", label: "Professors’ Apartments", zone: "faculty", group: "homes", note: "Curved and twin apartment blocks around a small court. Private homes." },
  { id: "houses", label: "Faculty Houses", zone: "houses", group: "homes", note: "Two-storey houses with small gardens. Private homes." },
  { id: "health", label: "Healthcare Centre", group: "more", zone: "health", note: "Across the lane from the IVH grounds." },
  { id: "park", label: "Biodiversity Park", group: "more", zone: "park", note: "Trees, flower beds and a pond, by the lane north of the Visitors’ Hostel." },
  { id: "temple", label: "Temple", group: "more", zone: "temple", note: "Beside Gangotri Hostel, with a pillared hall and a tall spire." },
  { id: "underpass", label: "Underpass", group: "more", zone: "underpass", note: "Walk between Campus 1 and Campus 2 without crossing the road." },
  { id: "road", label: "Road between campuses", zone: "road", group: "more", note: "The public road that divides Campus 1 and Campus 2. It passes over the underpass." },
  { id: "gate", label: "Main Gate Desk", group: "more", zone: "desk", note: "Security desk at the entrance." },
  { id: "admin", label: "Admin Block", group: "more", zone: "admin", note: "At the end of the entrance avenue." },
  { id: "convention", label: "Convention Centre", group: "more", zone: "convention", note: "The big hall under the blue roof." },
  { id: "cafeteria", label: "Cafeteria", group: "more", zone: "cafeteria", note: "Next to the library." },
  { id: "nescafe", label: "Nescafe", group: "more", zone: "nescafe", note: "Coffee kiosk with outdoor tables, by the road behind Lecture Theatre II." },
  { id: "mdp", label: "MDP Centre", zone: "mdp", group: "more", note: "Training centre near the main road." },
  { id: "guest", label: "Guest House", zone: "guest", group: "more", minor: true, note: "Campus 2, across the road." },
];

/** Big names laid over the ground. Not clickable. */
export const AREAS: { label: string; at: [number, number] }[] = [
  { label: "Campus 1", at: [225, -70] },
  { label: "Campus 2", at: [690, 255] },
];

export const placeOf = (id: string) => PLACES.find((p) => p.id === id);

export type XY = [number, number];

export interface CampusData {
  box: [number, number, number, number];
  slab: XY[];
  /** Outlines of the open ponds */
  ponds: XY[][];
  /** Cut in the ground for the underpass: centre line y, half width h, ramps x0-x1 and x2-x3 */
  under: { y: number; h: number; x0: number; x1: number; x2: number; x3: number };
  nodes: XY[];
  edges: [number, number][];
  /** x, y, size, kind of tree */
  trees: [number, number, number, number][];
  lamps: XY[];
  /** Small repeated things: x, y, turn, size, colour number */
  props: Record<string, [number, number, number, number, number][]>;
  places: Record<string, { at: XY; top: number; door: number }>;
}

/** Shortest walk along the campus roads and paths, in metres. */
export function walk(map: CampusData, from: string, to: string): { points: XY[]; metres: number } {
  const start = map.places[from]?.door, end = map.places[to]?.door;
  if (start === undefined || end === undefined) return { points: [], metres: 0 };
  const next: [number, number][][] = map.nodes.map(() => []);
  for (const [a, b] of map.edges) {
    const d = Math.hypot(map.nodes[a][0] - map.nodes[b][0], map.nodes[a][1] - map.nodes[b][1]);
    next[a].push([b, d]);
    next[b].push([a, d]);
  }
  const best = map.nodes.map(() => Infinity), back = map.nodes.map(() => -1), open = new Set([start]);
  best[start] = 0;
  while (open.size) {
    let at = -1;
    for (const n of open) if (at < 0 || best[n] < best[at]) at = n;
    open.delete(at);
    if (at === end) break;
    for (const [n, d] of next[at]) if (best[at] + d < best[n]) { best[n] = best[at] + d; back[n] = at; open.add(n); }
  }
  if (best[end] === Infinity) return { points: [], metres: 0 };
  const points: XY[] = [];
  for (let n = end; n >= 0; n = back[n]) points.unshift(map.nodes[n]);
  return { points, metres: best[end] };
}

/** Include entrances within 15 metres of a walking segment, including between graph nodes. */
export function routeZones(map: CampusData | null, trip: string[], route: XY[]) {
  const zones = new Set(trip.map(id => placeOf(id)?.zone));
  if (!map || route.length < 2) return zones;
  for (const place of PLACES) {
    const entrance = map.nodes[map.places[place.id]?.door];
    if (!entrance || zones.has(place.zone)) continue;
    const [x, y] = entrance;
    for (let i = 1; i < route.length; i++) {
      const [a, b] = route[i - 1];
      const dx = route[i][0] - a, dy = route[i][1] - b;
      const lengthSquared = dx * dx + dy * dy;
      if (!lengthSquared) continue;
      const t = Math.max(0, Math.min(1, ((x - a) * dx + (y - b) * dy) / lengthSquared));
      if (Math.hypot(x - a - t * dx, y - b - t * dy) <= 15) {
        zones.add(place.zone);
        break;
      }
    }
  }
  return zones;
}

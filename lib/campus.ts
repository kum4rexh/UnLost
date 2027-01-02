/** Shared by the browser and the server. */
import type { Student } from "./student";

export const ZONES = [
  { id: "academic", label: "Academic Block", words: ["academic", "exam", "lecture", "class", "lab"] },
  { id: "library", label: "Central Library", words: ["library", "reading"] },
  { id: "aravali", label: "Aravali Hostel", words: ["aravali", "hostel", "mess"] },
  { id: "desk", label: "Main Gate Desk", words: ["gate", "security"] },
  { id: "bh4", label: "BH4 Hostel", words: ["bh4", "bh-4", "satpura", "srisailam"] },
  { id: "nilgiri", label: "Nilgiri Hostel", words: ["nilgiri", "hostel"] },
  { id: "shivalik", label: "Shivalik Hostel", words: ["shivalik", "hostel"] },
  { id: "gangotri", label: "Gangotri Hostel", words: ["gangotri", "hostel"] },
  { id: "ivh", label: "International Visitors’ Hostel", words: ["ivh", "international", "visitors", "hostel"] },
  { id: "health", label: "Healthcare Centre", words: ["healthcare", "health", "clinic", "medical"] },
  { id: "sports", label: "Sports Complex", words: ["sports", "gym", "pool", "badminton"] },
  { id: "theatre", label: "Open Air Theatre", words: ["theatre", "amphitheatre"] },
  { id: "convention", label: "Convention Centre", words: ["convention", "auditorium"] },
  { id: "park", label: "Biodiversity Park", words: ["park", "biodiversity", "garden", "pond"] },
  { id: "temple", label: "Temple", words: ["temple", "mandir"] },
  { id: "cafeteria", label: "Cafeteria", words: ["cafeteria", "canteen"] },
  { id: "nescafe", label: "Nescafe", words: ["nescafe", "coffee"] },
  { id: "underpass", label: "Underpass", words: ["underpass", "tunnel", "subway"] },
  { id: "admin", label: "Admin Block", words: ["admin"] },
  { id: "pocketb", label: "Pocket B Hostel", words: ["pocketb", "pocket", "b"] },
  { id: "director", label: "Director’s Residence", words: ["director", "director\u2019s", "residence"] },
  { id: "faculty", label: "Professors’ Apartments", words: ["faculty", "professors\u2019", "apartments"] },
  { id: "houses", label: "Faculty Houses", words: ["houses", "faculty"] },
  { id: "road", label: "Road between campuses", words: ["road", "campuses"] },
  { id: "mdp", label: "MDP Centre", words: ["mdp"] },
  { id: "guest", label: "Guest House", words: ["guest"] },
] as const;

/** Always offered as filters. The others appear once something is reported there. */
export const MAIN_ZONES: readonly string[] = ["academic", "library", "aravali", "desk"];

export const zoneLabel = (id: string) => ZONES.find((z) => z.id === id)?.label ?? "Campus";

export const CATEGORIES = [
  { id: "calculator", label: "Calculator" },
  { id: "earbuds", label: "Earbuds" },
  { id: "keys", label: "Keys" },
  { id: "charger", label: "Charger" },
  { id: "id", label: "ID card" },
  { id: "bottle", label: "Bottle" },
  { id: "other", label: "Something else" },
] as const;

export const TAG_PRESETS = [
  "Found near the library",
  "Found in the Academic Block",
  "Found at Aravali hostel",
  "Left at the main gate desk",
] as const;

export const INSTITUTE_EMAIL = /^[a-z0-9._-]+@iiitm\.ac\.in$/;

/** Local dev server only, and only until Firebase is set up. */
export const DEMO_ACCOUNTS: { email: string; name: string }[] = !import.meta.env.DEV ? [] : [
  { email: "bcs_2026052@iiitm.ac.in", name: "Kumaresh" },
  { email: "bcs_2026049@iiitm.ac.in", name: "Komal Sharma" },
  { email: "bcs_2025999@iiitm.ac.in", name: "Test Student" },
];

export const RECOVERY = ["Same day", "Within a week", "Longer", "Never got it back"] as const;

export interface CampusItem {
  id: string;
  caseCode: string;
  title: string;
  category: string;
  place: string;
  zone: string;
  zones: string[];
  kind: "Lost" | "Found";
  date: string;
  timeApprox: string;
  details: string;
  route: string;
  photo: string;
  status: string;
  mine: boolean;
  reasons: string[];
  byPhoto: boolean;
}

export const MAX_CLAIM_ATTEMPTS = 3;

export interface ClaimView {
  id: string;
  status: string;
  answer: string;
  created: number;
  codeChecked: boolean;
  hasEvidence: boolean;
  /** Claimant only, once returned */
  thanked?: boolean;
  /** Finder only */
  who?: string;
  student?: Student;
  mentions?: string[];
  /** Claimant only, once approved */
  pickupCode?: string;
  deskLocation?: string;
}

export interface CaseDetail {
  item: CampusItem;
  events: { note: string; created: number }[];
  claims: ClaimView[];
  /** Finder only */
  hiddenClue?: string;
  deskLocation?: string;
  /** The viewer's own open lost reports, to link to a claim */
  myLost: { id: string; caseCode: string; title: string; category: string }[];
}

export interface StampView {
  id: string;
  title: string;
  category: string;
  place: string;
  note: string;
}

export interface TagView {
  id: string;
  tagCode: string;
  token: string;
  label: string;
  active: boolean;
  scans: {
    id: string;
    location: string;
    zone?: string;
    contact?: string;
    hasPhoto?: boolean;
    created: number;
  }[];
}

export interface Note {
  id: string;
  kind: string;
  title: string;
  body: string;
  reportId: string;
  read: boolean;
  created: number;
}

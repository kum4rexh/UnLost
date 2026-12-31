/** Programme codes used at the start of institute emails. Edit here if the institute adds or renames one. */
const BRANCHES: Record<string, { name: string; years: number }> = {
  bcs: { name: "Computer Science and Engineering", years: 4 },
  bee: { name: "Electrical and Electronics Engineering", years: 4 },
  bms: { name: "Mathematics and Scientific Computing", years: 4 },
  imt: { name: "Integrated B.Tech and M.Tech, IT", years: 5 },
  img: { name: "Integrated B.Tech and MBA", years: 5 },
};

export interface Student {
  name: string;
  /** Empty when the address doesn't follow the student pattern, for example staff */
  branch: string;
  roll: string;
  joined: number;
  year: string;
}

/** Reads bcs_2026052@iiitm.ac.in as branch BCS, joined 2026, roll number 052. The name comes from Google. */
export function studentOf(email: string, name: string, now = new Date()): Student {
  const m = /^([a-z]{2,4})[_-]?(20\d\d)(\d{3})@/.exec(email);
  if (!m) return { name, branch: "", roll: "", joined: 0, year: "" };
  const joined = Number(m[2]);
  const branch = BRANCHES[m[1]];
  // The academic year turns over in July
  const n = now.getFullYear() - joined + (now.getMonth() >= 6 ? 1 : 0);
  const suffix = n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th";
  return {
    name,
    branch: branch ? `${branch.name} (${m[1].toUpperCase()})` : m[1].toUpperCase(),
    roll: m[3],
    joined,
    year: n < 1 ? "Joining soon" : n > (branch?.years ?? 5) ? "Alumni" : `${n}${suffix} year`,
  };
}

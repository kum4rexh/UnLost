import { STUDIO_VECTORS } from "./studio-vectors";
import { database, testContext } from "./test-context";

import { demoSignIn } from "./server";

let ready = false;
let testReady = false;
let readyPromise: Promise<void> | null = null;
let testReadyPromise: Promise<void> | null = null;

/** Bump whenever tables, columns, or indexes change so existing DBs run migrations once. */
export const SCHEMA_VERSION_KEY = "__schema_version";
const SCHEMA_VERSION = "2027-01-03-qr-v2";

/** Columns added after the first release; existing databases get them on the next request. */
const ADDED_COLUMNS: [table: string, column: string, type: string][] = [
  ["reports", "zones", "TEXT NOT NULL DEFAULT ''"],
  ["reports", "image_vec", "TEXT NOT NULL DEFAULT ''"],
  ["reports", "text_vec", "TEXT NOT NULL DEFAULT ''"],
  ["claims", "code_checked", "INTEGER NOT NULL DEFAULT 0"],
  ["claims", "pickup_point", "TEXT NOT NULL DEFAULT ''"],
  ["claims", "lost_report_id", "TEXT NOT NULL DEFAULT ''"],
  ["claims", "evidence", "TEXT NOT NULL DEFAULT ''"],
  ["sessions", "via", "TEXT NOT NULL DEFAULT 'demo'"],
  ["qr_tags", "token", "TEXT NOT NULL DEFAULT ''"],
  ["qr_alerts", "zone", "TEXT NOT NULL DEFAULT ''"],
  ["qr_alerts", "contact", "TEXT NOT NULL DEFAULT ''"],
  ["qr_alerts", "photo", "TEXT NOT NULL DEFAULT ''"],
];

const NEW_TABLES = [
  `CREATE TABLE IF NOT EXISTS case_counter (id INTEGER PRIMARY KEY, last INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, email TEXT NOT NULL, expires INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, name TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY, email TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, body TEXT NOT NULL, report_id TEXT NOT NULL, for_report TEXT NOT NULL, read INTEGER NOT NULL, created INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS notifications_email ON notifications (email, created)`,
  `CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY, report_id TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS stamps (claim_id TEXT PRIMARY KEY, finder_email TEXT NOT NULL, title TEXT NOT NULL, category TEXT NOT NULL, place TEXT NOT NULL, note TEXT NOT NULL, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS surveys (person TEXT PRIMARY KEY, item TEXT NOT NULL, groups INTEGER NOT NULL, recovery TEXT NOT NULL, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS pilot_cases (n INTEGER PRIMARY KEY, route TEXT NOT NULL, item TEXT NOT NULL, query TEXT NOT NULL, target TEXT NOT NULL, keyword_rank INTEGER, clip_rank INTEGER, started INTEGER, returned INTEGER, outcome TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (endpoint TEXT PRIMARY KEY, email TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, created INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS push_email ON push_subscriptions (email)`,
  `CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, window_start INTEGER NOT NULL, count INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS app_settings (key TEXT PRIMARY KEY, value TEXT NOT NULL, updated INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS custom_categories (id TEXT PRIMARY KEY, label TEXT NOT NULL, keywords TEXT NOT NULL DEFAULT '', enabled INTEGER NOT NULL DEFAULT 1, sort_order INTEGER NOT NULL DEFAULT 100, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS custom_zones (id TEXT PRIMARY KEY, label TEXT NOT NULL, words TEXT NOT NULL DEFAULT '', is_main INTEGER NOT NULL DEFAULT 0, enabled INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS admin_audit (id TEXT PRIMARY KEY, admin_email TEXT NOT NULL, action TEXT NOT NULL, summary TEXT NOT NULL, created INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS admin_audit_created ON admin_audit (created)`,
];

const SEED_REPORTS = [
  {
    id: "cf-014-calc",
    case_code: "UL-014",
    owner: "seed-kinetix",
    title: "Black device, Academic Block",
    category: "calculator",
    place: "Academic Block",
    zone: "academic",
    kind: "Found",
    date: "2026-12-30",
    time_approx: "11:10 AM",
    details:
      "Picked up near Row 3 after the morning exam. Only the front is shown here.",
    hidden_clue: "moon sticker",
    desk_location: "Academic Block Ground Desk · Mr. Sharma",
    route: "Untagged",
    semantic_tags: "scientific calculator casio fx-991ex black device exam math academic block",
    email: "bcs_2026052@iiitm.ac.in",
    photo: "",
    status: "At desk",
    created: Date.now() - 1000 * 60 * 180,
  },
  {
    id: "cf-015-pods",
    case_code: "UL-015",
    owner: "seed-kinetix",
    title: "White earbud case",
    category: "earbuds",
    place: "Central Library",
    zone: "library",
    kind: "Found",
    date: "2026-12-30",
    time_approx: "12:40 PM",
    details:
      "Spotted outside the reading room bench. Registered QR tag KX-7F9A sent a zero-PII preset alert to the owner.",
    hidden_clue: "diagonal scratch",
    desk_location: "Library Issue Counter",
    route: "QR Tag",
    semantic_tags: "earbuds airpods tws white audio case headphones library",
    email: "bcs_2026049@iiitm.ac.in",
    photo: "",
    status: "At desk",
    created: Date.now() - 1000 * 60 * 140,
  },
  {
    id: "cf-016-keys",
    case_code: "UL-016",
    owner: "seed-kinetix",
    title: "Room key ring & brass tag",
    category: "keys",
    place: "Aravali Hostel",
    zone: "aravali",
    kind: "Found",
    date: "2026-12-30",
    time_approx: "01:15 PM",
    details:
      "Found on the staircase railing between the 1st and 2nd floor right after lunch.",
    hidden_clue: "blue rubber cap",
    desk_location: "Aravali Warden Desk",
    route: "Untagged",
    semantic_tags: "keys keychain brass ring room lock aravali hostel",
    email: "bcs_2026052@iiitm.ac.in",
    photo: "",
    status: "Open",
    created: Date.now() - 1000 * 60 * 110,
  },
  {
    id: "cf-017-charger",
    case_code: "UL-017",
    owner: "seed-kinetix",
    title: "65W USB-C power brick",
    category: "charger",
    place: "Central Library",
    zone: "library",
    kind: "Found",
    date: "2026-12-30",
    time_approx: "02:05 PM",
    details:
      "Left plugged into the corner socket in the silent reading zone. Cable coiled cleanly.",
    hidden_clue: "yellow tape",
    desk_location: "Library Security Desk",
    route: "Untagged",
    semantic_tags: "charger adapter 65w usb-c laptop power brick cable library",
    email: "bcs_2026049@iiitm.ac.in",
    photo: "",
    status: "At desk",
    created: Date.now() - 1000 * 60 * 75,
  },
  {
    id: "cf-018-id",
    case_code: "UL-018",
    owner: "seed-kinetix",
    title: "Institute student ID card",
    category: "id",
    place: "Main Gate Desk",
    zone: "desk",
    kind: "Found",
    date: "2026-12-30",
    time_approx: "03:20 PM",
    details:
      "Turned in near the main gate. Name and roll number are blurred on the public card for privacy.",
    hidden_clue: "teal knot",
    desk_location: "Main Gate Security Cabin",
    route: "Untagged",
    semantic_tags: "id card student badge lanyard identity gate iiitm",
    email: "bcs_2026052@iiitm.ac.in",
    photo: "",
    status: "At desk",
    created: Date.now() - 1000 * 60 * 40,
  },
  {
    id: "cf-019-calc2",
    case_code: "UL-019",
    owner: "seed-kinetix",
    title: "Grey graphing calculator",
    category: "calculator",
    place: "Academic Block",
    zone: "academic",
    kind: "Found",
    date: "2026-12-30",
    time_approx: "03:45 PM",
    details:
      "Look-alike model from the afternoon lab slot — stored separately from UL-014 for ownership verification.",
    hidden_clue: "initials",
    desk_location: "Academic Block Ground Desk",
    route: "Untagged",
    semantic_tags: "calculator graphing scientific grey math lab academic block",
    email: "bcs_2026049@iiitm.ac.in",
    photo: "",
    status: "Open",
    created: Date.now() - 1000 * 60 * 18,
  },
];

export async function ensureDb() {
  const testing = Boolean(testContext.getStore());
  if (testing ? testReady : ready) return;
  const inflight = testing ? testReadyPromise : readyPromise;
  if (inflight) return inflight;

  const task = initDb(testing).finally(() => {
    if (testing) testReadyPromise = null;
    else readyPromise = null;
  });
  if (testing) testReadyPromise = task;
  else readyPromise = task;
  return task;
}

async function initDb(testing: boolean) {
  const db = database();
  if (!db) return;

  // Fast path: 1 round-trip instead of 10+ on cold Worker starts once schema is current.
  try {
    const marker = await db
      .prepare("SELECT value FROM app_settings WHERE key = ?1")
      .bind(SCHEMA_VERSION_KEY)
      .first<{ value: string }>();
    if (marker?.value === SCHEMA_VERSION) {
      if (testing) testReady = true;
      else ready = true;
      return;
    }
  } catch {
    // Table doesn't exist yet on a fresh database; proceed with full setup.
  }

  await db.batch([
    db.prepare(`CREATE TABLE IF NOT EXISTS reports (
      id TEXT PRIMARY KEY,
      case_code TEXT NOT NULL,
      owner TEXT NOT NULL,
      title TEXT NOT NULL,
      category TEXT NOT NULL,
      place TEXT NOT NULL,
      zone TEXT NOT NULL,
      kind TEXT NOT NULL,
      date TEXT NOT NULL,
      time_approx TEXT NOT NULL,
      details TEXT NOT NULL,
      hidden_clue TEXT NOT NULL,
      desk_location TEXT NOT NULL,
      route TEXT NOT NULL,
      semantic_tags TEXT NOT NULL,
      email TEXT NOT NULL,
      photo TEXT NOT NULL,
      status TEXT NOT NULL,
      created INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS claims (
      id TEXT PRIMARY KEY,
      report_id TEXT NOT NULL,
      claimant_email TEXT NOT NULL,
      answer TEXT NOT NULL,
      status TEXT NOT NULL,
      pickup_code TEXT NOT NULL,
      code_used INTEGER NOT NULL,
      created INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS qr_tags (
      id TEXT PRIMARY KEY,
      tag_code TEXT NOT NULL,
      label TEXT NOT NULL,
      owner_email TEXT NOT NULL,
      active INTEGER NOT NULL,
      created INTEGER NOT NULL
    )`),
    db.prepare(`CREATE TABLE IF NOT EXISTS qr_alerts (
      id TEXT PRIMARY KEY,
      tag_id TEXT NOT NULL,
      tag_code TEXT NOT NULL,
      location TEXT NOT NULL,
      created INTEGER NOT NULL
    )`),
  ]);

  await db.batch(NEW_TABLES.map((q) => db.prepare(q)));
  const tables = [...new Set(ADDED_COLUMNS.map(([t]) => t))];
  const infos = await Promise.all(
    tables.map((table) => db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>())
  );
  const alterStmts: ReturnType<typeof db.prepare>[] = [];
  for (let i = 0; i < tables.length; i++) {
    const table = tables[i];
    const have = new Set(infos[i].results.map((c) => c.name));
    for (const [t, column, type] of ADDED_COLUMNS) {
      if (t === table && !have.has(column)) {
        alterStmts.push(db.prepare(`ALTER TABLE ${t} ADD COLUMN ${column} ${type}`));
      }
    }
  }
  if (alterStmts.length) await db.batch(alterStmts);

  const countRow = await db.prepare("SELECT EXISTS(SELECT 1 FROM reports) OR EXISTS(SELECT 1 FROM case_counter) AS c").first<{ c: number }>();
  if (!testing && demoSignIn() && (countRow?.c ?? 0) === 0) {
    const stmts = SEED_REPORTS.map((r) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO reports (id, case_code, owner, title, category, place, zone, kind, date, time_approx, details, hidden_clue, desk_location, route, semantic_tags, email, photo, status, created)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .bind(
          r.id,
          r.case_code,
          r.owner,
          r.title,
          r.category,
          r.place,
          r.zone,
          r.kind,
          r.date,
          r.time_approx,
          r.details,
          r.hidden_clue,
          r.desk_location,
          r.route,
          r.semantic_tags,
          r.email,
          r.photo,
          r.status,
          r.created
        )
    );
    await db.batch(stmts);
  }

  const tagCount = await db.prepare("SELECT COUNT(*) as c FROM qr_tags").first<{ c: number }>();
  if (!testing && demoSignIn() && (tagCount?.c ?? 0) === 0) {
    await db.batch([
      db
        .prepare(
          `INSERT OR IGNORE INTO qr_tags (id, tag_code, label, owner_email, active, created) VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind("tag-kx-7f9a", "KX-7F9A", "White Earbud Case", "bcs_2026049@iiitm.ac.in", 1, Date.now() - 86400000),
      db
        .prepare(
          `INSERT OR IGNORE INTO qr_tags (id, tag_code, label, owner_email, active, created) VALUES (?, ?, ?, ?, ?, ?)`
        )
        .bind("tag-kx-2b4d", "KX-2B4D", "Black Scientific Calculator", "bcs_2026052@iiitm.ac.in", 1, Date.now() - 43200000),
      db
        .prepare(
          `INSERT OR IGNORE INTO qr_alerts (id, tag_id, tag_code, location, created) VALUES (?, ?, ?, ?, ?)`
        )
        .bind("alert-seed-1", "tag-kx-7f9a", "KX-7F9A", "Found near the Central Library entrance", Date.now() - 1000 * 60 * 125),
    ]);
  }

  // Backfill rows written before these columns existed
  const seedVectors = SEED_REPORTS.filter((r) => STUDIO_VECTORS[r.category]).map((r) =>
    db
      .prepare(`UPDATE reports SET image_vec = ? WHERE id = ? AND image_vec = '' AND photo = ''`)
      .bind(STUDIO_VECTORS[r.category], r.id)
  );
  await db.batch([
    ...seedVectors,
    db.prepare("CREATE INDEX IF NOT EXISTS reports_created ON reports(created)"),
    db.prepare("CREATE INDEX IF NOT EXISTS reports_email_time ON reports(email, created)"),
    db.prepare("CREATE INDEX IF NOT EXISTS reports_code ON reports(case_code)"),
    db.prepare("CREATE INDEX IF NOT EXISTS reports_match ON reports(kind, status, category, created)"),
    db.prepare("CREATE INDEX IF NOT EXISTS reports_open_kind ON reports(kind, status, created)"),
    db.prepare("CREATE INDEX IF NOT EXISTS notifications_email_unread ON notifications(email, read, created)"),
    db.prepare("CREATE INDEX IF NOT EXISTS claims_report_time ON claims(report_id, created)"),
    db.prepare("CREATE INDEX IF NOT EXISTS claims_lost ON claims(lost_report_id) WHERE lost_report_id <> ''"),
    db.prepare("CREATE INDEX IF NOT EXISTS claims_person_time ON claims(claimant_email, created)"),
    db.prepare("CREATE INDEX IF NOT EXISTS events_report_time ON events(report_id, created)"),
    db.prepare("CREATE INDEX IF NOT EXISTS qr_scan_time ON qr_alerts(tag_id, created)"),
    db.prepare("CREATE INDEX IF NOT EXISTS qr_token ON qr_tags(token)"),
    db.prepare(`INSERT OR IGNORE INTO case_counter (id, last)
      SELECT 1, max(19, coalesce(max(cast(substr(case_code, 4) AS integer)), 0))
      FROM reports WHERE case_code LIKE 'UL-%' OR case_code LIKE 'CF-%'`),
    // Retire passes left open by older versions when a different finder returned the item.
    db.prepare(`UPDATE claims SET status = 'Rejected', pickup_code = '', code_used = 1
      WHERE status IN ('Pending', 'NeedsPhoto', 'Approved') AND lost_report_id <> ''
        AND lost_report_id IN (SELECT id FROM reports WHERE kind = 'Lost' AND status = 'Returned')`),
    // Early demo text named the desk in the public description
    db.prepare(`UPDATE reports SET details = ? WHERE id = 'cf-014-calc' AND details LIKE '%desk attendant%'`).bind(SEED_REPORTS[0].details),
    db.prepare(`UPDATE reports SET zones = zone WHERE zones = ''`),
    db.prepare(`UPDATE qr_tags SET token = lower(hex(randomblob(12))) WHERE token = ''`),
    db.prepare(
      `WITH RECURSIVE k(n) AS (SELECT 1 UNION ALL SELECT n + 1 FROM k WHERE n < 20)
       INSERT OR IGNORE INTO pilot_cases (n, route, item, query, target, outcome)
       SELECT n, CASE WHEN n <= 10 THEN 'tag' ELSE 'search' END, '', '', '', '' FROM k`
    ),
    db.prepare(
      `INSERT INTO app_settings (key, value, updated) VALUES (?1, ?2, ?3)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated = excluded.updated`
    ).bind(SCHEMA_VERSION_KEY, SCHEMA_VERSION, Date.now()),
  ]);

  if (testing) testReady = true;
  else ready = true;
}

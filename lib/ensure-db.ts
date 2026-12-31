import { env } from "cloudflare:workers";

import { demoSignIn } from "./server";

let ready = false;

/** MobileCLIP-S0 embeddings of the studio photos the seeded demo cases use (int8, base64). */
const STUDIO_VECTORS: Record<string, string> = {
  "calculator": "JeEc4AUQKOkA2xIKAv4dBNcP5bwf5/EM7wG3CPoXDQfz6pgT7/gDLPoLGQjzIP4EIAXdGgvhwO0fAwfw6RC+9cWWGBH35xD9/gMA7yAMAublBADmAADQCxHz6RkLGuDqCPfX8PX1CQIn+v74/IEP+hH/EvH59hkQExcs+w4QA//1LgIi9An/6twV/hD97eb8+Q7yCf368+Ye/fj3Bw7u9Rjq/gNO7uz12/z/8Snt7u/Z9Ckp/fsbzQASIfrcAvMC+hP7GxLvciIGFPX2+wkS5CMN/hX3Q+oE+NP4AO787PoWGAXmHgr1HDFG7hoMAu8E/ewM8Pv5DRD6BAn3/QT6CBQKLQHI6SPwKeYA5u0L+icNzwng/M3vAvLkyO/Z/gIQ/Rb2FPnqGvzt+vXs5Ano/+jw4vLm6SDyF9r87ALzFgH+/Ofr1ugKEP4vFhcG+ff6G/4O8SQW+/c68wb2wvXo2JoU8Pz38N3w+/A99Q7vBDYEAOT6/uEj//0L+/TnHPnp/Sj3GeADCv7mA9kSHQLzBgnABfT1Cv4FChZJ+xLxHwzs8xj3EAkM6x4XA/31/doMAgzc+A8CGNLlTBIHAvEFNPkfAtEEDO4R2vMEEPcO8AbpAOz79733Ghb45fgC9AIK7gvy/xTtGekDAgnqDvdByuUKD/72AfD19P/8AvRTHfY=",
  "charger": "BPgn+g3zLu3/IggR9wcPEOr3+uAo+uADDe4Y7+L2+iPp87MKAwHUPvL6IhYv8vL28gQF6wUDsvsRDPoAHsgALBee+erv5fgH+/UDFSAN/QTO8QX94P3o+QX/9uzz+9X30RgW/+T5/wXxBvkT6oEI9+4NEOUA+PX1+wQF3tsUDBbzOvgRvgc6ANf7DQUAC90RAA76vewT++wU6QLwChTs9w0I//DzEP4HGvD6FwECBebRDREPKPckE78EEwz1F/0A9uf46PH/awjlDBD49Pv9GBsBAuv/MQ30GpP1/h4LDA3v7Uz6+wIE1+kE8wIe8vvd9injDgn/9w8WD+XsEAD5FPP64v7XAuoj+/Hr+vr+DVQLCgf7IeIJ7/P2wQ4I++ja/g755AvuFPr2BfwHLCf++Cbu9jj97voC/vEO/ggB8vYLC+AMAgsX9/AkDRgZ/+0E/ebo7hwN8RMD3xUQ7vj048X8BtfpA/kDCDf8IAf9BS8LBwPqF+HwBj314/4ABgYHAQH2/wMDDfbqDRYA8PwLCuvq1/b7CgMXE/ogARYbEOsV9+3/BQIF9ADpCgMS9fzrA/7jCP8J/RcK+gEIFgUF8wn8AAwA+w78CwUPFfkK3gE19Aoi/ugJA/ktHvPVB/sbAxIC7v3/LA/z8f8CDdrt3+AwBBvv+QoN7/7z8/E49f0=",
  "earbuds": "HgsUBBL9Nt0GFP8XCAYVAucR9fn09dAWEePk/eX+D/j79rr8/v7hPtL5+iECAfAFBBL/7gT/vhsh9wInEyLzIiWVAPzh3v32CdwTAAr/BfAP/QQT+gP1/Q8bAPHc+O3+IuIQAOr9Bf7o/wD45KoMAPDnJe0F/vsmBvsG5vsm/vHpOvbt7O0PCMrV8v8ICe0FGRHx4+f7Dgwb2QQKDRDX7QsFEQvc9u34B+L5EA4B//DG9Sj9A/wM6cIFDB37AO4B+//67vP/fwAFAwn79gACEBX98vAFDw3tRaAHAgIFBgLF7RsFHP4Z5C9e5QT7/u4A6wfoC/MBAxAEAQ7cAQodCA4M4Q7K/c39Je4C9/ILF2Me3+/38aj+A+/p7P0Y7f/W+hMN7f8BCPv78/75QST7BRoBEiv11A8CDOcBEwANAvz+/f8V7vMI9/chEAsg7/8E9/Lm+f4F4BISHfv47vz289LyC/MD/v4QLiQQCQvt/wwU9gfxFwTt7jr84AXk//wW+xEIHA3u+AH/CPry/O79BwDq5/oB9fjmIRQe/gMSFu4DCRMPBwT3/Az2CfUL7hAB7wgoAxYH+RL7CvoAC/UCDR/8EA30AwEL/hD+7uP3AAAT8gsiBgMQ+NEA/ObsAhIPCfsLCA7uJf3vAuX5/+Hs1OMeAyn+9vYL/gb2CBQs8Ps=",
  "id": "DOor/gPaCK/yGvUUBBIWA/rx+/Dy+yj1BfP/BPgS9xAN/9v97/PmFQgD/gEG9vcN+fzfCRLvFB39EgHyDg0IKP6B9PX30xcOAhrxAwL28fgxDiP3DP7dAATq4Q4FC+P8HCn5AvP7CvQXBAvvGZQKFgUMBAAED/oREAP7Iwbg/fTxTfsH7vgG/M8A+Oz4CP4ADhL45wzn9doU+xXs/AzqCAgHCPMgAP4QCQ0OF+L2Afb8AgIdGPs28Pz89vDjBxMA/x0DCusGaeoIDvP6BwX8/hL75hEV8gQDVdn69Pb59vsWHB3kCeoB+9gCz+7w8RUi8hjxGwb88Rz8BAD3C/4ADB4EFPnR+ewMHfofDQD2BQIO9foK5rQEBvDz2+n7APvr9PT2/gf8HBoO8Bb2+OYM7vjp+dwf6QoB8e0V/wwM7gInCir9G/8NFf8iDgIB8hUB7+QK8AX1Bg0NBQEn+w4FCNsY+ADyDusGD//+EvDnIiX+8vb9EPEHEur49fT3Ggz/+gz2Cdr9GxMMChj48wzyDQYJ5PIC5vf7EQIhGP8KBQLz/e4C/PT5DfriF/Lh9e4NC/sf8/gK+OcTQvf/AAAYEQv9Awn9CgT0+eENEOTz+QP/8AgoB+cW79oC7gb4BPkbABj+7PUMIA39AxEPA/IG6wDzC/DzEALyG+wEBuoM+Aw=",
  "keys": "D/ksCQD8IxvpCfQGBiMIGAPtANMgCD8R5A0BFwPy8wf5D9LnBvzvDxL4BPQCBAocDu0pGQzr6f/o/xgp9QvtDBuBye/01fHdCUYL+gT8GOQPBAH4NfLr7Prw/w8J1+AA5grw6wf7F/j17QDM7cXsG/4b5gEM+ev3AOv+Ef4W/fkfN/UQAP/36+gW/fwK8/IF/Rb22xTwAen/7vr1Bgbs9e0jBPdBCvfp9fL6DxUTCOb9LfI0Fu4E8GAHAvv+BBEAFAj/NOrzWPz4Jfvs9O8V9P/r/BD+9APsFsEh+NwZ9PnwLRLkIdEG+vId0wzx4xcP/PTsDv0N9gnvASf86v/6EB7zEAfc/vP8AyIY9O322xkK3vnr3uDz/+sHvxTBCeuu8+8WIQX6HBrw3gH66OXgEvjl5s0k7/n1/Q/85/cRAPD7Ce4DDQEdJAkU9C8EAfUJ6AwA/O0ABBsXvwkG3v4M5sf9Ad7tCPET8Pv/DvjoSSYT5f766PwA7ggE7QUsSC4C/hXQHLr79Rk7+wkP8wn7+gYQ+AAI+vfoBwgC5fsn9AL8Bu3//AQDAQjrBfr4/g7lFAr3AQQUH/ATNRPf3gP5Fh3cGBf5DQYFGiQFEAH+HfsPDOUV+wsG5NAH+wckAOX/Dw33EggJHg31FhD55+v16gAgCOQQ7wj5OB3xGQEw7Qg="
};

/** Columns added after the first release; existing databases get them on the next request. */
const ADDED_COLUMNS: [table: string, column: string, type: string][] = [
  ["reports", "zones", "TEXT NOT NULL DEFAULT ''"],
  ["reports", "image_vec", "TEXT NOT NULL DEFAULT ''"],
  ["reports", "text_vec", "TEXT NOT NULL DEFAULT ''"],
  ["claims", "code_checked", "INTEGER NOT NULL DEFAULT 0"],
  ["claims", "lost_report_id", "TEXT NOT NULL DEFAULT ''"],
  ["claims", "evidence", "TEXT NOT NULL DEFAULT ''"],
  ["sessions", "via", "TEXT NOT NULL DEFAULT 'demo'"],
  ["qr_tags", "token", "TEXT NOT NULL DEFAULT ''"],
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
  if (ready) return;
  const db = env.DB;
  if (!db) return;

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
  for (const table of new Set(ADDED_COLUMNS.map(([t]) => t))) {
    const info = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
    const have = new Set(info.results.map((c) => c.name));
    for (const [t, column, type] of ADDED_COLUMNS) {
      if (t === table && !have.has(column)) {
        await db.prepare(`ALTER TABLE ${t} ADD COLUMN ${column} ${type}`).run();
      }
    }
  }

  const countRow = await db.prepare("SELECT EXISTS(SELECT 1 FROM reports) OR EXISTS(SELECT 1 FROM case_counter) AS c").first<{ c: number }>();
  if (demoSignIn() && (countRow?.c ?? 0) === 0) {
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
  if (demoSignIn() && (tagCount?.c ?? 0) === 0) {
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
  ]);

  ready = true;
}

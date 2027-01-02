import { sqliteTable, text, integer } from "drizzle-orm/sqlite-core";

// One row, initialized above the largest existing case number. Deletions never lower it.
export const caseCounter = sqliteTable("case_counter", {
  id: integer("id").primaryKey(),
  last: integer("last").notNull(),
});

export const reports = sqliteTable("reports", {
  id: text("id").primaryKey(),
  caseCode: text("case_code").notNull(),
  owner: text("owner").notNull(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  place: text("place").notNull(),
  zone: text("zone").notNull(), // primary landmark
  zones: text("zones").notNull().default(""), // every landmark the reporter picked, comma-separated
  kind: text("kind").notNull(), // "Lost" | "Found"
  date: text("date").notNull(),
  timeApprox: text("time_approx").notNull(),
  details: text("details").notNull(),
  hiddenClue: text("hidden_clue").notNull(), // finder + reviewer only, never in a public response
  deskLocation: text("desk_location").notNull(), // finder + approved claimant only
  route: text("route").notNull(), // "Untagged" | "QR Tag"
  semanticTags: text("semantic_tags").notNull(),
  email: text("email").notNull(), // verified institute email of the reporter
  photo: text("photo").notNull(),
  imageVec: text("image_vec").notNull().default(""), // CLIP embedding of the photo
  textVec: text("text_vec").notNull().default(""), // CLIP embedding of the description
  status: text("status").notNull(), // "Open" | "At desk" | "Returned"
  created: integer("created").notNull(),
});

export const claims = sqliteTable("claims", {
  id: text("id").primaryKey(),
  reportId: text("report_id").notNull(),
  claimantEmail: text("claimant_email").notNull(),
  answer: text("answer").notNull(),
  status: text("status").notNull(), // "Pending" | "NeedsPhoto" | "Approved" | "Rejected" | "Returned"
  pickupCode: text("pickup_code").notNull(), // claimant only
  codeUsed: integer("code_used").notNull(), // 1 once the owner confirms receipt
  codeChecked: integer("code_checked").notNull().default(0), // 1 once the finder has checked it
  pickupPoint: text("pickup_point").notNull().default(""),
  lostReportId: text("lost_report_id").notNull().default(""),
  evidence: text("evidence").notNull().default(""), // older photo, finder only
  created: integer("created").notNull(),
});

export const qrTags = sqliteTable("qr_tags", {
  id: text("id").primaryKey(),
  tagCode: text("tag_code").notNull(), // short label printed on the sticker
  token: text("token").notNull().default(""), // random part of the scan link
  label: text("label").notNull(),
  ownerEmail: text("owner_email").notNull(),
  active: integer("active").notNull(), // 1 | 0
  created: integer("created").notNull(),
});

export const qrAlerts = sqliteTable("qr_alerts", {
  id: text("id").primaryKey(),
  tagId: text("tag_id").notNull(),
  tagCode: text("tag_code").notNull(),
  location: text("location").notNull(),
  zone: text("zone").notNull().default(""),
  contact: text("contact").notNull().default(""),
  photo: text("photo").notNull().default(""),
  created: integer("created").notNull(),
});

export const sessions = sqliteTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  email: text("email").notNull(),
  via: text("via").notNull().default("demo"), // "google" | "demo" (local dev server only)
  expires: integer("expires").notNull(),
});

export const users = sqliteTable("users", {
  email: text("email").primaryKey(),
  name: text("name").notNull(), // from their Google account
});

export const notifications = sqliteTable("notifications", {
  id: text("id").primaryKey(),
  email: text("email").notNull(),
  kind: text("kind").notNull(), // "match" | "claim" | "pickup" | "tag"
  title: text("title").notNull(),
  body: text("body").notNull(),
  reportId: text("report_id").notNull(), // case to open
  forReport: text("for_report").notNull(), // the recipient's own report, so closing it stops its alerts
  read: integer("read").notNull(),
  created: integer("created").notNull(),
});

export const events = sqliteTable("events", {
  id: text("id").primaryKey(),
  reportId: text("report_id").notNull(),
  note: text("note").notNull(), // public wording, never a location or a clue
  created: integer("created").notNull(),
});

/** One thank-you per finished claim, kept by the finder. */
export const stamps = sqliteTable("stamps", {
  claimId: text("claim_id").primaryKey(),
  finderEmail: text("finder_email").notNull(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  place: text("place").notNull(),
  note: text("note").notNull(), // finder only
  created: integer("created").notNull(),
});

export const surveys = sqliteTable("surveys", {
  person: text("person").primaryKey(), // hash of the email: one answer each, not traceable by reading the table
  item: text("item").notNull(),
  groups: integer("groups").notNull(),
  recovery: text("recovery").notNull(),
  created: integer("created").notNull(),
});

export const pilotCases = sqliteTable("pilot_cases", {
  n: integer("n").primaryKey(),
  route: text("route").notNull(), // "tag" | "search"
  item: text("item").notNull(),
  query: text("query").notNull(),
  target: text("target").notNull(), // case code of the correct report
  keywordRank: integer("keyword_rank"), // 0 = not found
  clipRank: integer("clip_rank"),
  started: integer("started"),
  returned: integer("returned"),
  outcome: text("outcome").notNull(), // "" | "returned" | "unresolved" | "wrong"
});

export const pushSubscriptions = sqliteTable("push_subscriptions", {
  endpoint: text("endpoint").primaryKey(),
  email: text("email").notNull(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  created: integer("created").notNull(),
});

export const rateLimits = sqliteTable("rate_limits", {
  key: text("key").primaryKey(),
  windowStart: integer("window_start").notNull(),
  count: integer("count").notNull(),
});

export const appSettings = sqliteTable("app_settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updated: integer("updated").notNull(),
});

export const customCategories = sqliteTable("custom_categories", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  keywords: text("keywords").notNull().default(""),
  enabled: integer("enabled").notNull().default(1),
  sortOrder: integer("sort_order").notNull().default(100),
  created: integer("created").notNull(),
});

export const customZones = sqliteTable("custom_zones", {
  id: text("id").primaryKey(),
  label: text("label").notNull(),
  words: text("words").notNull().default(""),
  isMain: integer("is_main").notNull().default(0),
  enabled: integer("enabled").notNull().default(1),
  created: integer("created").notNull(),
});

export const adminAudit = sqliteTable("admin_audit", {
  id: text("id").primaryKey(),
  adminEmail: text("admin_email").notNull(),
  action: text("action").notNull(),
  summary: text("summary").notNull(),
  created: integer("created").notNull(),
});

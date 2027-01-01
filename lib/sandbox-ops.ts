import { env } from "cloudflare:workers";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../db";
import {
  caseCounter,
  claims,
  events,
  notifications,
  qrAlerts,
  qrTags,
  rateLimits,
  reports,
  stamps,
} from "../db/schema";
import { ensureDb } from "./ensure-db";
import { testAccounts } from "./test-accounts";
import { testContext } from "./test-context";

export interface SandboxCounts {
  reports: number;
  lost: number;
  found: number;
  open: number;
  returned: number;
  seeded: number;
  claims: number;
  qrTags: number;
  notifications: number;
  stamps: number;
  rateLimits: number;
}

function assertSandboxDb(): D1Database {
  const testDb = env.TEST_DB;
  if (!testDb || testDb === env.DB) {
    throw new Error("Test storage unavailable.");
  }
  return testDb;
}

async function ensureSandboxUsers(testDb: D1Database) {
  await testDb.batch(
    testAccounts.map((a) =>
      testDb
        .prepare("INSERT INTO users (email, name) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET name = excluded.name")
        .bind(a.email, a.name)
    )
  );
}

async function readCountsInContext(): Promise<SandboxCounts> {
  const db = getDb();
  const [rep, cl, tags, notes, st, rl] = await Promise.all([
    db
      .select({
        total: sql<number>`count(*)`,
        lost: sql<number>`sum(case when ${reports.kind} = 'Lost' then 1 else 0 end)`,
        found: sql<number>`sum(case when ${reports.kind} = 'Found' then 1 else 0 end)`,
        open: sql<number>`sum(case when ${reports.status} <> 'Returned' then 1 else 0 end)`,
        returned: sql<number>`sum(case when ${reports.status} = 'Returned' then 1 else 0 end)`,
        seeded: sql<number>`sum(case when ${reports.owner} = 'admin-seed' then 1 else 0 end)`,
      })
      .from(reports)
      .get(),
    db.select({ c: sql<number>`count(*)` }).from(claims).get(),
    db.select({ c: sql<number>`count(*)` }).from(qrTags).get(),
    db.select({ c: sql<number>`count(*)` }).from(notifications).get(),
    db.select({ c: sql<number>`count(*)` }).from(stamps).get(),
    db.select({ c: sql<number>`count(*)` }).from(rateLimits).get(),
  ]);
  return {
    reports: rep?.total ?? 0,
    lost: rep?.lost ?? 0,
    found: rep?.found ?? 0,
    open: rep?.open ?? 0,
    returned: rep?.returned ?? 0,
    seeded: rep?.seeded ?? 0,
    claims: cl?.c ?? 0,
    qrTags: tags?.c ?? 0,
    notifications: notes?.c ?? 0,
    stamps: st?.c ?? 0,
    rateLimits: rl?.c ?? 0,
  };
}

export async function getSandboxCounts(): Promise<SandboxCounts | null> {
  const testDb = env.TEST_DB;
  if (!testDb || testDb === env.DB) return null;
  try {
    return await testContext.run({ db: testDb, email: testAccounts[0].email, id: testAccounts[0].id }, async () => {
      await ensureDb();
      return readCountsInContext();
    });
  } catch {
    return null;
  }
}

export async function seedSandboxSamples(): Promise<{ added: number; counts: SandboxCounts }> {
  const testDb = assertSandboxDb();
  return testContext.run({ db: testDb, email: testAccounts[0].email, id: testAccounts[0].id }, async () => {
    await ensureDb();
    await ensureSandboxUsers(testDb);
    const db = getDb();
    const now = Date.now();
    const today = new Date().toISOString().slice(0, 10);
    const samples = [
      {
        title: "[TEST] Black Casio FX-991EX",
        category: "calculator",
        place: "Academic Block",
        zone: "academic",
        zones: "academic",
        kind: "Found",
        timeApprox: "10:30 AM",
        details: "Sample test mode item found near LT-1.",
        hiddenClue: "tiny blue dot on back",
        deskLocation: "Academic Block Desk",
        status: "At desk",
        email: testAccounts[0].email,
      },
      {
        title: "[TEST] White TWS earbuds case",
        category: "earbuds",
        place: "Central Library",
        zone: "library",
        zones: "library",
        kind: "Found",
        timeApprox: "12:15 PM",
        details: "Sample test mode item found on 2nd floor reading table.",
        hiddenClue: "silver initial engraved",
        deskLocation: "Library Issue Counter",
        status: "Open",
        email: testAccounts[1].email,
      },
      {
        title: "[TEST] Brass hostel room keys",
        category: "keys",
        place: "Aravali Hostel",
        zone: "aravali",
        zones: "aravali",
        kind: "Lost",
        timeApprox: "01:45 PM",
        details: "Sample test mode lost report near hostel mess corridor.",
        hiddenClue: "",
        deskLocation: "",
        status: "Open",
        email: testAccounts[2].email,
      },
      {
        title: "[TEST] 65W USB-C laptop charger",
        category: "charger",
        place: "Main Gate Desk",
        zone: "desk",
        zones: "desk",
        kind: "Found",
        timeApprox: "03:00 PM",
        details: "Sample test mode charger turned in at security desk.",
        hiddenClue: "yellow velcro strap",
        deskLocation: "Main Gate Security Cabin",
        status: "At desk",
        email: testAccounts[3].email,
      },
    ];
    for (const s of samples) {
      const [num] = await db
        .update(caseCounter)
        .set({ last: sql`${caseCounter.last} + 1` })
        .where(eq(caseCounter.id, 1))
        .returning();
      await db.insert(reports).values({
        id: `test-${crypto.randomUUID().slice(0, 8)}`,
        caseCode: `UL-${String(num?.last ?? 1).padStart(3, "0")}`,
        owner: "admin-seed",
        title: s.title,
        category: s.category,
        place: s.place,
        zone: s.zone,
        zones: s.zones,
        kind: s.kind,
        date: today,
        timeApprox: s.timeApprox,
        details: s.details,
        hiddenClue: s.hiddenClue,
        deskLocation: s.deskLocation,
        route: "Untagged",
        semanticTags: "test sample admin sandbox",
        email: s.email,
        photo: "",
        imageVec: "",
        textVec: "",
        status: s.status,
        created: now,
      });
    }
    return { added: samples.length, counts: await readCountsInContext() };
  });
}

export async function resetSandboxData(): Promise<{ counts: SandboxCounts }> {
  const testDb = assertSandboxDb();
  return testContext.run({ db: testDb, email: testAccounts[0].email, id: testAccounts[0].id }, async () => {
    await ensureDb();
    const db = getDb();
    await db.batch([
      db.delete(claims),
      db.delete(events),
      db.delete(notifications),
      db.delete(qrAlerts),
      db.delete(qrTags),
      db.delete(stamps),
      db.delete(reports),
      db.delete(rateLimits),
      db.update(caseCounter).set({ last: 0 }).where(eq(caseCounter.id, 1)),
    ]);
    await ensureSandboxUsers(testDb);
    return { counts: await readCountsInContext() };
  });
}

import { env } from "cloudflare:workers";
import { ensureDb } from "../../../../lib/ensure-db";
import { fail, isAdmin, json, viewer } from "../../../../lib/server";
import { getSandboxCounts, resetSandboxData, seedSandboxSamples } from "../../../../lib/sandbox-ops";
import { testContext } from "../../../../lib/test-context";
import { testAccounts } from "../../../../lib/test-accounts";
import * as items from "../../items/route";
import * as claims from "../../claims/route";
import * as search from "../../search/route";
import * as inbox from "../../inbox/route";
import * as stamps from "../../stamps/route";
import * as qr from "../../qr/route";
import * as auth from "../../auth/route";
import * as config from "../../config/route";

// Explicit allowlist. Never expose session creation, admin changes or push registration.
const routes = new Map<string, (r: Request) => Promise<Response>>([
  ["GET auth", auth.GET], ["GET config", config.GET],
  ["GET items", items.GET], ["POST items", items.POST], ["PATCH items", items.PATCH], ["DELETE items", items.DELETE],
  ["GET claims", claims.GET], ["POST claims", claims.POST], ["PATCH claims", claims.PATCH],
  ["GET inbox", inbox.GET], ["PATCH inbox", inbox.PATCH], ["POST search", search.POST],
  ["GET stamps", stamps.GET], ["POST stamps", stamps.POST],
  ["GET qr", qr.GET], ["POST qr", qr.POST], ["PATCH qr", qr.PATCH],
]);

async function dispatch(r: Request) {
  await ensureDb();
  const admin = await viewer(r);
  if (!admin || !isAdmin(admin)) return fail("Admin sign-in required.", admin ? 403 : 401);
  const params = new URL(r.url).searchParams;
  const actor = testAccounts.find(a => a.id === params.get("actor"));
  if (!actor) return fail("Choose a test account.");
  const db = env.TEST_DB;
  if (!db || db === env.DB) return fail("Test storage unavailable.", 503);
  const key = r.method + " " + params.get("resource");
  const handle = routes.get(key);
  return testContext.run({ db, email: actor.email, id: actor.id }, async () => {
    if (key === "POST start") {
      await ensureDb();
      await db.batch(
        testAccounts.map(a =>
          db.prepare("INSERT INTO users (email,name) VALUES (?,?) ON CONFLICT(email) DO UPDATE SET name = excluded.name").bind(a.email, a.name)
        )
      );
      return json({ ok: true, counts: await getSandboxCounts() });
    }
    if (key === "GET stats") {
      return json({ ok: true, counts: await getSandboxCounts() });
    }
    if (key === "POST seed") {
      const seeded = await seedSandboxSamples();
      return json({ ok: true, added: seeded.added, counts: seeded.counts });
    }
    if (key === "POST reset") {
      const b = (await r.json().catch(() => ({}))) as { confirm?: boolean };
      if (b.confirm !== true) return fail("Confirmation required to reset test mode data.", 400);
      const cleared = await resetSandboxData();
      return json({ ok: true, counts: cleared.counts });
    }
    if (!handle) return fail("Unavailable in test mode.", 404);
    const response = await handle(r);
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "private, no-store");
    return new Response(response.body, { status: response.status, headers });
  });
}

export const GET = dispatch;
export const POST = dispatch;
export const DELETE = dispatch;
export const PATCH = dispatch;

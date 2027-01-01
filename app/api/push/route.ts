import { env } from "cloudflare:workers";
import { and, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { pushSubscriptions } from "../../../db/schema";
import { ensureDb } from "../../../lib/ensure-db";
import { canPush, isAllowedPushEndpoint } from "../../../lib/push";
import { checkRateLimit } from "../../../lib/rate-limit";
import { fail, json, readJson, viewer } from "../../../lib/server";

/** Returns whether Web Push is configured and the public VAPID key needed by PushManager.subscribe(). */
export async function GET() {
  return json({ enabled: canPush(), publicKey: canPush() ? env.VAPID_PUBLIC_KEY : "" });
}

export async function POST(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in first.", 401);
  if (!(await checkRateLimit(`push:${me}`, 10, 60_000))) {
    return fail("Too many alert setup requests. Wait a minute and try again.", 429);
  }
  const body = await readJson<{ endpoint?: string; keys?: { p256dh?: string; auth?: string } }>(r);
  if (!body) return fail("Invalid request body.");
  const endpoint = String(body.endpoint ?? "").trim();
  const p256dh = String(body.keys?.p256dh ?? "").trim();
  const auth = String(body.keys?.auth ?? "").trim();
  if (!isAllowedPushEndpoint(endpoint) || !p256dh || !auth) {
    return fail("That notification subscription looked invalid.");
  }
  await getDb()
    .insert(pushSubscriptions)
    .values({ endpoint, email: me, p256dh, auth, created: Date.now() })
    .onConflictDoUpdate({
      target: pushSubscriptions.endpoint,
      set: { email: me, p256dh, auth, created: Date.now() },
    });
  return json({ ok: true });
}

export async function DELETE(r: Request) {
  await ensureDb();
  const me = await viewer(r);
  if (!me) return fail("Sign in first.", 401);
  const body = (await r.json().catch(() => ({}))) as { endpoint?: string };
  if (body.endpoint) {
    await getDb()
      .delete(pushSubscriptions)
      .where(and(eq(pushSubscriptions.endpoint, body.endpoint), eq(pushSubscriptions.email, me)));
  } else {
    await getDb().delete(pushSubscriptions).where(eq(pushSubscriptions.email, me));
  }
  return json({ ok: true });
}

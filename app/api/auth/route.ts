import { eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { sessions, users } from "../../../db/schema";
import { DEMO_ACCOUNTS } from "../../../lib/campus";
import { ensureDb } from "../../../lib/ensure-db";
import { firebaseConfig } from "../../../lib/firebase-config";
import { verifyGoogleTokenDetailed } from "../../../lib/google-token";
import { checkRateLimit, clientIp } from "../../../lib/rate-limit";
import { COOKIE, demoSignIn, fail, isAdmin, json, randomFrom, sha256, viewer } from "../../../lib/server";
import { studentOf } from "../../../lib/student";

const THIRTY_DAYS = 2_592_000;

export async function GET(r: Request) {
  await ensureDb();
  const email = await viewer(r);
  const user = email ? await getDb().select().from(users).where(eq(users.email, email)).get() : undefined;
  return json({
    email,
    team: isAdmin(email),
    demo: demoSignIn(),
    student: email ? studentOf(email, user?.name ?? email.split("@")[0]) : null,
  });
}

/** Trades a Google sign-in for a UnLost session. Only verified @iiitm.ac.in accounts get one. */
export async function POST(r: Request) {
  await ensureDb();
  const body = (await r.json().catch(() => ({}))) as { action?: string; idToken?: string; demo?: string };
  const cookie = (value: string, age: number) =>
    `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${new URL(r.url).protocol === "https:" ? "; Secure" : ""}`;

  if (body.action === "signout") {
    const token = new RegExp(`${COOKIE}=([a-f0-9]{64})`).exec(r.headers.get("cookie") ?? "")?.[1];
    if (token) await getDb().delete(sessions).where(eq(sessions.tokenHash, await sha256(token)));
    return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie("", 0), "Cache-Control": "no-store" } });
  }

  if (!demoSignIn() && !(await checkRateLimit(`auth:${clientIp(r)}`, 20, 60_000))) {
    return fail("Too many sign-in attempts. Please wait a minute and try again.", 429);
  }

  const demo = demoSignIn() ? DEMO_ACCOUNTS.find((d) => d.email === body.demo) : undefined;
  let person: { email: string; name: string } | null = demo ?? null;
  if (!person) {
    const result = await verifyGoogleTokenDetailed(String(body.idToken ?? ""), firebaseConfig.projectId);
    if (!result.ok) {
      console.warn("[auth] rejected:", result.reason);
      return fail(result.message, result.status);
    }
    person = result.user;
  }

  await getDb().insert(users).values({ email: person.email, name: person.name }).onConflictDoUpdate({ target: users.email, set: { name: person.name } });
  const token = randomFrom("0123456789abcdef", 64);
  await getDb().insert(sessions).values({
    tokenHash: await sha256(token),
    email: person.email,
    via: demo ? "demo" : "google",
    expires: Date.now() + THIRTY_DAYS * 1000,
  });
  return Response.json({ ok: true }, { headers: { "Set-Cookie": cookie(token, THIRTY_DAYS) } });
}

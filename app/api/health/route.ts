import { env } from "cloudflare:workers";
import { canPush } from "../../../lib/push";
import { canMail } from "../../../lib/server";

/** Lightweight public health probe with live D1 ping (zero PII, zero secrets). */
export async function GET() {
  const started = Date.now();
  let dbOk = false;
  if (env.DB) {
    try {
      const row = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
      dbOk = row?.ok === 1;
    } catch {
      dbOk = false;
    }
  }
  const ok = dbOk;
  return Response.json(
    {
      ok,
      db: dbOk,
      push: canPush(),
      mail: canMail(),
      latencyMs: Date.now() - started,
      time: Date.now(),
    },
    {
      status: ok ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

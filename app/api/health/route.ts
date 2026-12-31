import { env } from "cloudflare:workers";
import { canPush } from "../../../lib/push";
import { canMail, json } from "../../../lib/server";

/** Lightweight public health probe (zero PII, zero secrets). */
export async function GET() {
  return json({
    ok: true,
    db: Boolean(env.DB),
    push: canPush(),
    mail: canMail(),
    time: Date.now(),
  });
}

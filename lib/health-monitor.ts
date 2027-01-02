import { env } from "cloudflare:workers";
import { getAppConfig } from "./config";
import { canPush, sendPushBatch } from "./push";
import { getAdminEmails } from "./server";

export interface HealthCheckResult {
  ok: boolean;
  db: boolean;
  config: boolean;
  latencyMs: number;
  alerted: boolean;
}

const ALERT_COOLDOWN_MS = 3 * 60 * 60 * 1000;
let lastMemoryAlertAt = 0;

/**
 * Checks core live dependencies (D1 + public app config).
 * Sends a rate-limited Web Push alert to admins only when a check fails.
 */
export async function runHealthMonitor(now = Date.now()): Promise<HealthCheckResult> {
  const started = now;
  let dbOk = false;
  let configOk = false;

  if (env.DB) {
    try {
      const row = await env.DB.prepare("SELECT 1 AS ok").first<{ ok: number }>();
      dbOk = row?.ok === 1;
    } catch {
      dbOk = false;
    }
  }

  if (dbOk) {
    try {
      const cfg = await getAppConfig();
      configOk = Boolean(cfg?.settings?.siteName);
    } catch {
      configOk = false;
    }
  }

  const ok = dbOk && configOk;
  let alerted = false;

  if (!ok && canPush()) {
    const admins = getAdminEmails();
    if (admins.length > 0 && now - lastMemoryAlertAt >= ALERT_COOLDOWN_MS) {
      let cooldownActive = false;
      if (dbOk && env.DB) {
        try {
          const prev = await env.DB
            .prepare("SELECT value FROM app_settings WHERE key = ?1")
            .bind("lastHealthAlertAt")
            .first<{ value: string }>();
          const prevTs = Number(prev?.value ?? "0");
          if (Number.isFinite(prevTs) && now - prevTs < ALERT_COOLDOWN_MS) {
            cooldownActive = true;
          }
        } catch {
          cooldownActive = false;
        }
      }

      if (!cooldownActive) {
        lastMemoryAlertAt = now;
        const issue = !dbOk ? "D1 database ping failed" : "App config failed to load";
        try {
          await sendPushBatch(
            admins.map((email) => ({
              email,
              title: "UnLost health alert",
              body: `${issue}. Open /admin or check Cloudflare logs.`,
              url: "/admin",
            }))
          );
          alerted = true;
        } catch {
          alerted = false;
        }
        if (dbOk && env.DB && alerted) {
          await env.DB
            .prepare(
              "INSERT INTO app_settings (key, value, updated) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated = excluded.updated"
            )
            .bind("lastHealthAlertAt", String(now), now)
            .run()
            .catch(() => null);
        }
      }
    }
  }

  return {
    ok,
    db: dbOk,
    config: configOk,
    latencyMs: Date.now() - started,
    alerted,
  };
}

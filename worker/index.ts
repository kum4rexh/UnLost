import handler from "vinext/server/fetch-handler";
import { runHealthMonitor } from "../lib/health-monitor";
import { runLifecycle } from "../lib/lifecycle";

const MUTATING_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);
const MAX_API_BODY_BYTES = 1_200_000;

function buildCsp(isHttps: boolean, isAdminPath: boolean): string {
  const directives = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://cdn.jsdelivr.net https://apis.google.com https://www.gstatic.com https://ssl.gstatic.com",
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: blob: https://lh3.googleusercontent.com",
    "connect-src 'self' blob: https://cdn.jsdelivr.net https://huggingface.co https://*.hf.co https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.googleapis.com https://www.google.com https://www.gstatic.com https://ssl.gstatic.com https://project-d2cf84c5-8ddd-4bcc-a14.firebaseapp.com https://accounts.google.com",
    "worker-src 'self' blob:",
    "frame-src 'self' https://project-d2cf84c5-8ddd-4bcc-a14.firebaseapp.com https://accounts.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    isAdminPath ? "frame-ancestors 'none'" : "frame-ancestors 'self'",
  ];
  if (isHttps) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

function applySecurityHeaders(response: Response, url: URL): Response {
  const isApi = url.pathname.startsWith("/api/");
  const isAdminPath = url.pathname.startsWith("/admin");
  const headers = new Headers(response.headers);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("X-Permitted-Cross-Domain-Policies", "none");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("X-Frame-Options", isAdminPath || isApi ? "DENY" : "SAMEORIGIN");
  headers.set("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  headers.set("Permissions-Policy", "camera=(self), microphone=(), geolocation=(), payment=(), usb=()");
  if (isApi || isAdminPath) {
    headers.set("Cross-Origin-Resource-Policy", "same-origin");
  }
  if (url.protocol === "https:") {
    headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  }
  if (isApi) {
    headers.set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'");
  } else {
    const ct = headers.get("content-type") ?? "";
    if (!ct || ct.includes("text/html")) {
      headers.set("Content-Security-Policy", buildCsp(url.protocol === "https:", isAdminPath));
    }
  }
  if (isAdminPath || isApi || url.pathname.startsWith("/t/")) {
    headers.set("X-Robots-Tag", "noindex, nofollow");
  }
  if (isApi && !headers.has("Cache-Control")) {
    headers.set("Cache-Control", "no-store");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function checkEdgeGuards(request: Request, url: URL): Response | null {
  if (!url.pathname.startsWith("/api/")) return null;
  if (MUTATING_METHODS.has(request.method)) {
    const fetchSite = request.headers.get("sec-fetch-site");
    if (fetchSite === "cross-site") {
      return Response.json({ error: "Cross-site requests are blocked." }, { status: 403 });
    }
    const origin = request.headers.get("origin");
    if (origin) {
      try {
        if (new URL(origin).origin !== url.origin) {
          return Response.json({ error: "Invalid request origin." }, { status: 403 });
        }
      } catch {
        return Response.json({ error: "Invalid request origin." }, { status: 403 });
      }
    }
    const contentLen = Number(request.headers.get("content-length") ?? "0");
    if (Number.isFinite(contentLen) && contentLen > MAX_API_BODY_BYTES) {
      return Response.json({ error: "Request payload too large." }, { status: 413 });
    }
  }
  return null;
}

async function enforceBodyLimit(request: Request): Promise<{ request: Request; blocked: Response | null }> {
  const hasLen = request.headers.has("content-length");
  if (hasLen || !request.body) return { request, blocked: null };
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_API_BODY_BYTES) {
      await reader.cancel().catch(() => null);
      return {
        request,
        blocked: Response.json({ error: "Request payload too large." }, { status: 413 }),
      };
    }
    chunks.push(value);
  }
  const merged = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    merged.set(c, offset);
    offset += c.byteLength;
  }
  return {
    request: new Request(request.url, {
      method: request.method,
      headers: request.headers,
      body: merged,
    }),
    blocked: null,
  };
}

const worker = {
  async fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext) {
    // Serve Firebase popup helpers on our origin without forwarding session cookies.
    const url = new URL(request.url);
    if (url.pathname.startsWith("/__/auth/")) {
      if (!["GET", "HEAD", "POST"].includes(request.method)) return new Response(null, { status: 405 });
      url.hostname = "project-d2cf84c5-8ddd-4bcc-a14.firebaseapp.com";
      url.protocol = "https:";
      url.port = "";
      const headers = new Headers();
      for (const name of ["content-type", "accept", "user-agent"]) {
        const value = request.headers.get(name);
        if (value) headers.set(name, value);
      }
      return fetch(url, { method: request.method, headers, body: request.body, redirect: "manual" });
    }

    const blocked = checkEdgeGuards(request, url);
    if (blocked) return applySecurityHeaders(blocked, url);

    let req = request;
    if (url.pathname.startsWith("/api/") && MUTATING_METHODS.has(request.method)) {
      const checked = await enforceBodyLimit(request);
      if (checked.blocked) return applySecurityHeaders(checked.blocked, url);
      req = checked.request;
    }

    try {
      const res = await handler.fetch(req, env, ctx);
      return applySecurityHeaders(res, url);
    } catch (err) {
      console.error("[worker] unhandled error:", url.pathname, err instanceof Error ? err.message : "unknown");
      const fallback = url.pathname.startsWith("/api/")
        ? Response.json({ error: "Something went wrong. Please try again." }, { status: 500 })
        : new Response("Something went wrong. Please refresh and try again.", { status: 500, headers: { "Content-Type": "text/plain; charset=utf-8" } });
      return applySecurityHeaders(fallback, url);
    }
  },

  async scheduled(controller: ScheduledController, _env: Cloudflare.Env, ctx: ExecutionContext) {
    ctx.waitUntil(
      runHealthMonitor()
        .then((h) => {
          if (h.ok) console.log("[health] ok:", JSON.stringify(h));
          else console.error("[health] degraded:", JSON.stringify(h));
        })
        .catch((err) => console.error("[health] monitor error:", err))
    );
    if (controller.cron === "0 9 * * *" || !controller.cron) {
      ctx.waitUntil(
        runLifecycle()
          .then((r) => console.log("[lifecycle] completed:", JSON.stringify(r)))
          .catch((err) => console.warn("[lifecycle] failed:", err))
      );
    }
  },
};

export default worker;

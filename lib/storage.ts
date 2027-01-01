import { testContext } from "./test-context";
import { env } from "cloudflare:workers";

const R2_PREFIX = "r2:";

function dataUrlToBytes(dataUrl: string): Uint8Array<ArrayBuffer> {
  const b64 = dataUrl.split(",")[1] ?? "";
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Stores a JPEG data URL in Cloudflare R2 when BUCKET is bound (returning "r2:<key>"),
 * or returns the original data URL for D1 fallback in local dev / tests.
 */
export async function savePhoto(kind: "reports" | "evidence", id: string, dataUrl: string): Promise<string> {
  if (!dataUrl) return "";
  const bucket = testContext.getStore() ? undefined : env.BUCKET;
  if (!bucket) return dataUrl;
  const key = `${kind}/${id}.jpg`;
  const bytes = dataUrlToBytes(dataUrl);
  await bucket.put(key, bytes, { httpMetadata: { contentType: "image/jpeg" } });
  return `${R2_PREFIX}${key}`;
}

/** Streams a photo from either R2 ("r2:<key>") or a legacy D1 base64 data URL. */
export async function readPhotoResponse(stored: string, cacheControl: string): Promise<Response> {
  if (!stored) return new Response(null, { status: 404 });
  if (stored.startsWith(R2_PREFIX)) {
    const bucket = testContext.getStore() ? undefined : env.BUCKET;
    if (!bucket) return new Response(null, { status: 404 });
    const obj = await bucket.get(stored.slice(R2_PREFIX.length));
    if (!obj) return new Response(null, { status: 404 });
    return new Response(obj.body, {
      headers: { "Content-Type": obj.httpMetadata?.contentType || "image/jpeg", "Cache-Control": cacheControl },
    });
  }
  return new Response(dataUrlToBytes(stored), {
    headers: { "Content-Type": "image/jpeg", "Cache-Control": cacheControl },
  });
}

/** Best-effort deletion of an R2 object when a report or claim is removed. */
export async function deletePhoto(stored: string): Promise<void> {
  if (!stored || !stored.startsWith(R2_PREFIX)) return;
  const bucket = testContext.getStore() ? undefined : env.BUCKET;
  if (!bucket) return;
  await bucket.delete(stored.slice(R2_PREFIX.length)).catch(() => null);
}

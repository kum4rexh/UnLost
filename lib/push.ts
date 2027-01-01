import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { pushSubscriptions } from "../db/schema";

export const canPush = () => Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);

const ALLOWED_PUSH_EXACT = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "updates-autopush.stage.mozaws.net",
  "push.apple.com",
]);

const ALLOWED_PUSH_SUFFIXES = [
  ".push.apple.com",
  ".notify.windows.com",
  ".push.samsungosp.com",
];

/** Restricts Web Push delivery to official browser push services to prevent SSRF. */
export function isAllowedPushEndpoint(raw: string): boolean {
  if (!raw || raw.length > 1024) return false;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return false;
  const host = url.hostname.toLowerCase();
  return ALLOWED_PUSH_EXACT.has(host) || ALLOWED_PUSH_SUFFIXES.some((s) => host.endsWith(s));
}

const b64url = (bytes: ArrayBuffer | Uint8Array): string => {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (let i = 0; i < arr.length; i++) s += String.fromCharCode(arr[i]);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

const unb64url = (str: string): Uint8Array => {
  const pad = "=".repeat((4 - (str.length % 4)) % 4);
  const bin = atob((str + pad).replace(/-/g, "+").replace(/_/g, "/"));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};

const toArrayBuf = (u: Uint8Array): ArrayBuffer =>
  u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength) as ArrayBuffer;

const concat = (...parts: Uint8Array[]): Uint8Array => {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
};

async function createVapidJwt(audience: string): Promise<string> {
  const enc = new TextEncoder();
  const header = b64url(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const payload = b64url(enc.encode(JSON.stringify({ aud: audience, exp, sub: env.VAPID_SUBJECT })));
  const unsigned = `${header}.${payload}`;
  const jwk = JSON.parse(env.VAPID_PRIVATE_KEY!) as JsonWebKey;
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, key, enc.encode(unsigned));
  return `${unsigned}.${b64url(sig)}`;
}

async function hkdf(salt: Uint8Array, ikm: Uint8Array, info: Uint8Array, length: number): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey("raw", toArrayBuf(ikm), "HKDF", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "HKDF", hash: "SHA-256", salt: toArrayBuf(salt), info: toArrayBuf(info) },
    key,
    length * 8
  );
  return new Uint8Array(bits);
}

/** Encrypts a Web Push payload per RFC 8291 (aes128gcm) using pure Web Crypto API. */
async function encryptPayload(payload: Uint8Array, p256dhB64: string, authB64: string): Promise<Uint8Array> {
  const enc = new TextEncoder();
  const uaPub = unb64url(p256dhB64);
  const authSecret = unb64url(authB64);

  const serverKeys = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const uaKey = await crypto.subtle.importKey("raw", toArrayBuf(uaPub), { name: "ECDH", namedCurve: "P-256" }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, serverKeys.privateKey, 256));
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", serverKeys.publicKey));

  const keyInfo = concat(enc.encode("WebPush: info\0"), uaPub, asPub);
  const ikm = await hkdf(authSecret, shared, keyInfo, 32);

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);

  const aesKey = await crypto.subtle.importKey("raw", toArrayBuf(cek), "AES-GCM", false, ["encrypt"]);
  const padded = concat(payload, new Uint8Array([2])); // final record delimiter
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: toArrayBuf(nonce) }, aesKey, toArrayBuf(padded)));

  const rs = new Uint8Array(4);
  new DataView(rs.buffer).setUint32(0, 4096, false);
  const header = concat(salt, rs, new Uint8Array([asPub.length]), asPub);
  return concat(header, ct);
}

export interface PushMessage {
  email: string;
  title: string;
  body: string;
  url?: string;
}

/** Sends Web Push notifications to every stored device for the given recipients and prunes dead endpoints. */
export async function sendPushBatch(messages: PushMessage[]): Promise<void> {
  if (!canPush() || !messages.length) return;
  const db = getDb();
  const byEmail = new Map<string, PushMessage[]>();
  for (const m of messages) {
    const list = byEmail.get(m.email) ?? [];
    list.push(m);
    byEmail.set(m.email, list);
  }
  const enc = new TextEncoder();

  await Promise.allSettled(
    [...byEmail.entries()].map(async ([email, list]) => {
      const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.email, email));
      if (!subs.length) return;
      for (const msg of list) {
        const bodyBytes = enc.encode(JSON.stringify({ title: msg.title, body: msg.body, url: msg.url || "/desk" }));
        await Promise.allSettled(
          subs.map(async (sub) => {
            if (!isAllowedPushEndpoint(sub.endpoint)) {
              await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, sub.endpoint));
              return;
            }
            const origin = new URL(sub.endpoint).origin;
            const [jwt, encrypted] = await Promise.all([
              createVapidJwt(origin),
              encryptPayload(bodyBytes, sub.p256dh, sub.auth),
            ]);
            const res = await fetch(sub.endpoint, {
              method: "POST",
              headers: {
                Authorization: `vapid t=${jwt}, k=${env.VAPID_PUBLIC_KEY}`,
                "Content-Encoding": "aes128gcm",
                "Content-Type": "application/octet-stream",
                TTL: "86400",
              },
              body: toArrayBuf(encrypted),
            });
            console.info("Web Push provider status", res.status);
            // Remove expired/unsubscribed browser endpoints automatically
            if (res.status === 404 || res.status === 410) {
              await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, sub.endpoint));
            }
          })
        );
      }
    })
  );
}

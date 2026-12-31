import { INSTITUTE_EMAIL } from "./campus";

const KEYS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

type Key = JsonWebKey & { kid: string };
let cached: { keys: Key[]; until: number } | null = null;

async function googleKeys(): Promise<Key[]> {
  if (cached && cached.until > Date.now()) return cached.keys;
  const res = await fetch(KEYS_URL);
  if (!res.ok) throw new Error("Google's signing keys are unavailable");
  const age = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 300);
  const { keys } = (await res.json()) as { keys: Key[] };
  cached = { keys, until: Date.now() + age * 1000 };
  return keys;
}

const bytes = (part: string) => Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const parse = (part: string) => JSON.parse(new TextDecoder().decode(bytes(part))) as Record<string, unknown>;

/**
 * Checks a Firebase ID token by Google's published rules, then the campus rule:
 * a recent Google sign-in with a verified @iiitm.ac.in address. Returns null for anything else.
 */
export async function verifyGoogleToken(token: string, projectId: string, getKeys = googleKeys): Promise<{ email: string; name: string } | null> {
  const parts = token.split(".");
  if (!projectId || parts.length !== 3) return null;
  let head, claims;
  try {
    head = parse(parts[0]);
    claims = parse(parts[1]);
    if (head.alg !== "RS256") return null;
    const jwk = (await getKeys()).find((k) => k.kid === head!.kid);
    if (!jwk) return null;
    const rsa = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, rsa, false, ["verify"]);
    if (!(await crypto.subtle.verify(rsa.name, key, bytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`)))) return null;
  } catch {
    return null;
  }
  const now = Date.now() / 1000;
  const email = String(claims.email ?? "").toLowerCase();
  const provider = (claims.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider;
  const ok =
    claims.aud === projectId &&
    claims.iss === `https://securetoken.google.com/${projectId}` &&
    typeof claims.sub === "string" && claims.sub !== "" &&
    Number(claims.exp) > now &&
    Number(claims.iat) <= now + 60 &&
    Number(claims.auth_time) <= now + 60 &&
    Number(claims.auth_time) > now - 600 &&
    provider === "google.com" &&
    claims.email_verified === true &&
    INSTITUTE_EMAIL.test(email);
  return ok ? { email, name: String(claims.name ?? "").trim().slice(0, 80) || email.split("@")[0] } : null;
}

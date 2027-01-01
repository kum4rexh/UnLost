import { INSTITUTE_EMAIL } from "./campus";

const KEYS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

export type KeyFetcher = (forceRefresh?: boolean) => Promise<Key[]>;
type Key = JsonWebKey & { kid: string };
let cached: { keys: Key[]; until: number } | null = null;

async function googleKeys(forceRefresh = false): Promise<Key[]> {
  if (!forceRefresh && cached && cached.until > Date.now()) return cached.keys;
  const res = await fetch(KEYS_URL, forceRefresh ? { cache: "no-store" } : undefined);
  if (!res.ok) throw new Error("Google's signing keys are unavailable");
  const age = Number(/max-age=(\d+)/.exec(res.headers.get("cache-control") ?? "")?.[1] ?? 300);
  const { keys } = (await res.json()) as { keys: Key[] };
  cached = { keys, until: Date.now() + Math.max(age, 60) * 1000 };
  return keys;
}

const bytes = (part: string) => Uint8Array.from(atob(part.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const parse = (part: string) => JSON.parse(new TextDecoder().decode(bytes(part))) as Record<string, unknown>;

export type VerifyReason =
  | "malformed"
  | "bad_algorithm"
  | "bad_key"
  | "bad_signature"
  | "invalid_audience"
  | "invalid_issuer"
  | "missing_subject"
  | "expired"
  | "future_token"
  | "wrong_provider"
  | "unverified_email"
  | "wrong_domain";

export type VerifyResult =
  | { ok: true; user: { email: string; name: string } }
  | { ok: false; reason: VerifyReason; status: number; message: string };

const failResult = (reason: VerifyReason, status: number, message: string): VerifyResult => ({
  ok: false,
  reason,
  status,
  message,
});

/**
 * Checks a Firebase ID token by Google's published rules, then the campus rule:
 * a valid, verified @iiitm.ac.in Google sign-in. Refetches JWKs once on key rotation.
 */
export async function verifyGoogleTokenDetailed(
  token: string,
  projectId: string,
  getKeys: KeyFetcher = googleKeys
): Promise<VerifyResult> {
  const parts = token.split(".");
  if (!projectId || parts.length !== 3) {
    return failResult("malformed", 401, "Your Google sign-in token was invalid. Please try signing in again.");
  }

  let head: Record<string, unknown>;
  let claims: Record<string, unknown>;
  try {
    head = parse(parts[0]);
    claims = parse(parts[1]);
  } catch {
    return failResult("malformed", 401, "Could not read your Google sign-in token. Please try signing in again.");
  }

  if (head.alg !== "RS256") {
    return failResult("bad_algorithm", 401, "Unsupported sign-in token format. Please try again.");
  }

  let jwk: Key | undefined;
  try {
    jwk = (await getKeys(false)).find((k) => k.kid === head.kid);
    if (!jwk) {
      // Google rotates signing keys periodically; bypass isolate cache once before rejecting.
      jwk = (await getKeys(true)).find((k) => k.kid === head.kid);
    }
  } catch {
    return failResult("bad_key", 503, "Google’s verification keys are temporarily unavailable. Please try again.");
  }
  if (!jwk) {
    return failResult("bad_key", 401, "Your Google sign-in key could not be verified. Please try signing in again.");
  }

  try {
    const rsa = { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" };
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e }, rsa, false, ["verify"]);
    const validSig = await crypto.subtle.verify(
      rsa.name,
      key,
      bytes(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
    );
    if (!validSig) {
      return failResult("bad_signature", 401, "Your Google sign-in could not be verified. Please try again.");
    }
  } catch {
    return failResult("bad_signature", 401, "Your Google sign-in could not be verified. Please try again.");
  }

  const now = Date.now() / 1000;
  if (claims.aud !== projectId) {
    return failResult("invalid_audience", 401, "Sign-in token is not for this app. Please refresh and try again.");
  }
  if (claims.iss !== `https://securetoken.google.com/${projectId}`) {
    return failResult("invalid_issuer", 401, "Sign-in token issuer is invalid. Please refresh and try again.");
  }
  if (typeof claims.sub !== "string" || claims.sub === "") {
    return failResult("missing_subject", 401, "Sign-in token is missing account info. Please try again.");
  }

  const exp = Number(claims.exp);
  if (!Number.isFinite(exp) || exp <= now) {
    return failResult("expired", 401, "Your Google sign-in expired. Please click Continue with Google again.");
  }

  const iat = Number(claims.iat);
  const authTime = claims.auth_time === undefined ? iat : Number(claims.auth_time);
  if (!Number.isFinite(iat) || iat > now + 120 || !Number.isFinite(authTime) || authTime > now + 120) {
    return failResult("future_token", 401, "Your device clock looks out of sync. Please try signing in again.");
  }

  const provider = (claims.firebase as { sign_in_provider?: string } | undefined)?.sign_in_provider;
  if (provider !== "google.com") {
    return failResult("wrong_provider", 403, "Please sign in using Google with your @iiitm.ac.in account.");
  }

  if (claims.email_verified !== true) {
    return failResult("unverified_email", 403, "Your Google email address is not verified.");
  }

  const email = String(claims.email ?? "").trim().toLowerCase();
  if (!INSTITUTE_EMAIL.test(email)) {
    return failResult("wrong_domain", 403, "Only @iiitm.ac.in Google accounts can sign in.");
  }

  return {
    ok: true,
    user: {
      email,
      name: String(claims.name ?? "").trim().slice(0, 80) || email.split("@")[0],
    },
  };
}

export async function verifyGoogleToken(
  token: string,
  projectId: string,
  getKeys: KeyFetcher = googleKeys
): Promise<{ email: string; name: string } | null> {
  const result = await verifyGoogleTokenDetailed(token, projectId, getKeys);
  return result.ok ? result.user : null;
}

import assert from "node:assert/strict";
import { createSign, generateKeyPairSync } from "node:crypto";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";

// Resolve extensionless relative TypeScript imports (e.g. "./campus") under Node 24
// and stub Vite's import.meta.env when loading lib/campus.ts outside Vite.
registerHooks({
  resolve(specifier, context, nextResolve) {
    if (
      specifier.startsWith(".") &&
      !/\.[a-z]+$/i.test(specifier) &&
      context.parentURL?.endsWith(".ts")
    ) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/lib/campus.ts")) {
      const source = readFileSync(new URL(url), "utf8").replaceAll("import.meta.env.DEV", "false");
      return { format: "module-typescript", source, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});

const { verifyGoogleToken, verifyGoogleTokenDetailed } = await import("../lib/google-token.ts");

const PROJECT = "project-test-unlost";
const b64url = (input) => Buffer.from(input).toString("base64url");

function makeKey(kid) {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
  const jwk = { ...publicKey.export({ format: "jwk" }), kid };
  return { kid, jwk, privateKey };
}

function signToken(claims, key, headerOverrides = {}) {
  const head = { alg: "RS256", typ: "JWT", kid: key.kid, ...headerOverrides };
  const data = `${b64url(JSON.stringify(head))}.${b64url(JSON.stringify(claims))}`;
  const sig = createSign("RSA-SHA256").update(data).end().sign(key.privateKey);
  return `${data}.${sig.toString("base64url")}`;
}

const now = Math.floor(Date.now() / 1000);
const baseClaims = (overrides = {}) => ({
  aud: PROJECT,
  iss: `https://securetoken.google.com/${PROJECT}`,
  sub: "uid-123",
  iat: now - 30,
  auth_time: now - 30,
  exp: now + 3600,
  email: "bcs_2026052@iiitm.ac.in",
  email_verified: true,
  name: "Kumaresh",
  firebase: { sign_in_provider: "google.com" },
  ...overrides,
});

const key1 = makeKey("kid-1");
const key2 = makeKey("kid-2");

// 1. Valid token with auth_time 2 hours old MUST PASS (regression test for stale auth_time trap).
const staleAuthToken = signToken(baseClaims({ auth_time: now - 7200 }), key1);
const staleOk = await verifyGoogleTokenDetailed(staleAuthToken, PROJECT, async () => [key1.jwk]);
assert.equal(staleOk.ok, true);
assert.equal(staleOk.user.email, "bcs_2026052@iiitm.ac.in");
assert.equal(staleOk.user.name, "Kumaresh");

// 2. Backward-compatible verifyGoogleToken helper returns user object.
assert.deepEqual(await verifyGoogleToken(staleAuthToken, PROJECT, async () => [key1.jwk]), {
  email: "bcs_2026052@iiitm.ac.in",
  name: "Kumaresh",
});

// 3. JWK rotation: unknown kid triggers one forceRefresh=true call and succeeds.
const rotatedCalls = [];
const rotatedToken = signToken(baseClaims({ email: "bcs_2026049@iiitm.ac.in", name: "Komal" }), key2);
const rotatedRes = await verifyGoogleTokenDetailed(rotatedToken, PROJECT, async (force = false) => {
  rotatedCalls.push(force);
  return force ? [key2.jwk] : [key1.jwk];
});
assert.equal(rotatedRes.ok, true);
assert.deepEqual(rotatedCalls, [false, true]);
assert.equal(rotatedRes.user.email, "bcs_2026049@iiitm.ac.in");

// 4. Rejections return exact reason codes.
const rejectCases = [
  ["malformed", "not-a-jwt"],
  ["bad_algorithm", signToken(baseClaims(), key1, { alg: "HS256" })],
  ["bad_key", signToken(baseClaims(), key2)],
  ["bad_signature", `${signToken(baseClaims(), key1).slice(0, -4)}AAAA`],
  ["invalid_audience", signToken(baseClaims({ aud: "other-project" }), key1)],
  ["invalid_issuer", signToken(baseClaims({ iss: "https://securetoken.google.com/other" }), key1)],
  ["missing_subject", signToken(baseClaims({ sub: "" }), key1)],
  ["expired", signToken(baseClaims({ exp: now - 10 }), key1)],
  ["future_token", signToken(baseClaims({ iat: now + 600 }), key1)],
  ["wrong_provider", signToken(baseClaims({ firebase: { sign_in_provider: "password" } }), key1)],
  ["unverified_email", signToken(baseClaims({ email_verified: false }), key1)],
  ["wrong_domain", signToken(baseClaims({ email: "user@gmail.com" }), key1)],
];

for (const [expected, tok] of rejectCases) {
  const res = await verifyGoogleTokenDetailed(tok, PROJECT, async () => [key1.jwk]);
  assert.equal(res.ok, false, `Expected ${expected} to fail`);
  assert.equal(res.reason, expected, `Expected reason ${expected}, got ${res.reason}`);
}

console.log("PASS auth token tests: stale auth_time, JWK rotation refresh, and all 12 rejection reasons");

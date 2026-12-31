# UnLost Deployment Guide

UnLost runs on **Cloudflare Workers + D1** (free tier, no R2 or card required) with Firebase Google Auth restricted to `@iiitm.ac.in`.

- **Live site:** https://unlost.abv-iiitm.workers.dev/
- **Admin console:** https://unlost.abv-iiitm.workers.dev/admin (server-side allowlist in `lib/server.ts`)

## 1. Cloudflare D1 Database
```bash
npx wrangler login
npx wrangler d1 create campusfix-db
```
Paste the returned `database_id` into `wrangler.jsonc` under `d1_databases[0].database_id`.
Tables and indexes initialize automatically on the first request via `lib/ensure-db.ts`.

## 2. Closed-Tab Web Push (VAPID)
Generate a P-256 keypair in Node 22+:
```bash
node -e '
const { webcrypto } = require("crypto");
(async () => {
  const kp = await webcrypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
  const pub = Buffer.from(await webcrypto.subtle.exportKey("raw", kp.publicKey)).toString("base64url");
  const priv = JSON.stringify(await webcrypto.subtle.exportKey("jwk", kp.privateKey));
  console.log("VAPID_PUBLIC_KEY=" + pub);
  console.log("VAPID_PRIVATE_KEY=" + priv);
})();
'
```
Upload as Worker secrets:
```bash
npx wrangler secret put VAPID_PUBLIC_KEY
npx wrangler secret put VAPID_PRIVATE_KEY
```
Keep `VAPID_SUBJECT` in `wrangler.jsonc` set to a valid `mailto:` address.

## 3. Optional Email Alerts (Resend)
Email fallback is optional — in-app alerts and Web Push already work without it. To enable email delivery once you attach a custom domain:
```bash
npx wrangler secret put RESEND_API_KEY
```
Set `MAIL_FROM` in `wrangler.jsonc` to a verified sender address on your Resend domain.

## 4. Firebase Authorised Domain
In Firebase Console (`kinetixlostandfound`) → **Authentication → Settings → Authorised domains**, ensure `unlost.abv-iiitm.workers.dev` (and any future custom domain) is listed.
Non-`@iiitm.ac.in` accounts are rejected server-side in `lib/google-token.ts`.

## 5. Build, Verify & Deploy
```bash
npx tsc --noEmit
npm run test:recovery
npm run test:admin
npm run build
npx wrangler deploy
```

## Notes
- Compressed photos are stored directly in D1 so the entire deployment stays within Cloudflare's free tier without R2. If a `BUCKET` R2 binding is ever added later, the app automatically switches new uploads to R2.
- Rate limits are enforced in D1 (`rate_limits` table) across auth, report creation, search, claims, stamps, QR tag registration/scans, push subscriptions, and `/admin`.
- Health check endpoint: `GET /api/health`.

<div align="center">

<a href="https://unlost.abv-iiitm.workers.dev/">
  <img src="docs/assets/social-preview.png" alt="UnLost — Lost on campus. Found in one place." width="100%" />
</a>

<br />
<img src="docs/assets/headings/hero-title.svg" alt="UnLost — Lost on campus. Found in one place." width="760" />
<br />

### 🌐 **Visit Live:** [https://unlost.abv-iiitm.workers.dev/](https://unlost.abv-iiitm.workers.dev/)

*One verified, privacy-first lost &amp; found for every batch, hostel, and academic block at **ABV-IIITM Gwalior**.*

<p>
  <a href="https://unlost.abv-iiitm.workers.dev/"><img src="https://img.shields.io/badge/LAUNCH%20SITE-unlost.abv--iiitm.workers.dev-f59e0b?style=for-the-badge&logo=cloudflare&logoColor=09090b" alt="Live Site" /></a>
  <a href="#tech-stack"><img src="https://img.shields.io/badge/STACK-Next.js%20%2B%20Workers%20%2B%20D1-1c1710?style=for-the-badge&logo=cloudflareworkers&logoColor=fbbf24" alt="Stack" /></a>
  <a href="#retrace-your-day--interactive-3d-campus-map"><img src="https://img.shields.io/badge/3D%20MAP-Three.js%20WebGL-0c2042?style=for-the-badge&logo=threedotjs&logoColor=38bdf8" alt="Three.js" /></a>
  <a href="#highlights"><img src="https://img.shields.io/badge/VISION-MobileCLIP--S0-0c2e24?style=for-the-badge&logo=onnx&logoColor=34d399" alt="MobileCLIP-S0" /></a>
  <a href="#security--privacy"><img src="https://img.shields.io/badge/SECURITY-RS256%20%C2%B7%20CSRF%20%C2%B7%20HSTS-09090b?style=for-the-badge&labelColor=09090b&color=34d399" alt="Security" /></a>
</p>

<p>
  <a href="#tour"><b>Tour</b></a> &nbsp;•&nbsp;
  <a href="#how-it-works"><b>How It Works</b></a> &nbsp;•&nbsp;
  <a href="#highlights"><b>Highlights</b></a> &nbsp;•&nbsp;
  <a href="#architecture"><b>Architecture</b></a> &nbsp;•&nbsp;
  <a href="#security--privacy"><b>Security</b></a> &nbsp;•&nbsp;
  <a href="#admin-command-control"><b>Admin Console</b></a> &nbsp;•&nbsp;
  <a href="#developers"><b>Run Locally</b></a> &nbsp;•&nbsp;
  <a href="#team-kinetix"><b>Team</b></a>
</p>

</div>

<p align="center"><img src="docs/assets/divider.svg" alt="" width="100%" /></p>

> [!IMPORTANT]
> **The problem:** Lost-and-found messages disappear in WhatsApp group noise within minutes—and posting full photos publicly invites fake claims.
>
> **UnLost** replaces scattered group chats with **on-device AI photo &amp; text matching**, an **interactive 3D campus map**, **hidden-clue private claims**, **single-use pickup codes**, and **zero-PII QR tags**.

<p align="center">
  <img src="docs/assets/stats-bar.svg" alt="UnLost at a glance" width="100%" />
</p>

<br />

<a id="highlights"></a>
<img src="docs/assets/headings/highlights.svg" alt="Highlights" height="40" />

<table>
  <tr>
    <td width="50%" valign="top">
      <h4>🔍 Search in Your Own Words or Photo</h4>
      Type <i>“something for maths”</i> or drop an old photo—matched right inside the browser using <b>MobileCLIP-S0</b> embeddings plus zone &amp; time proximity.
    </td>
    <td width="50%" valign="top">
      <h4>🔒 Private Clue Verification</h4>
      Finders post only a front photo publicly and keep one identifying clue secret on the server. Approved owners unlock a <b>one-use pickup code</b>.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>🗺️ 3D Campus Retrace</h4>
      Tap buildings on the <b>Three.js WebGL</b> campus model to trace your walk across <b>1,122+ Dijkstra routes</b> and inspect everything found along your path.
    </td>
    <td width="50%" valign="top">
      <h4>🏷️ Zero-PII Printable QR Tags</h4>
      Stick a revocable QR tag on earbuds, calculators, or keys. Finders scan, tap a preset location (no sign-in needed), and you get an instant alert.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>🔔 Closed-Tab Web Push Alerts</h4>
      Real-time in-app inbox paired with <b>ES256 VAPID Web Push</b> notifications for matches, claims, pickup updates, tag scans, and thank-you stamps.
    </td>
    <td width="50%" valign="top">
      <h4>🛠️ Command Control Admin Console</h4>
      Restricted <code>/admin</code> portal with live D1 settings, <b>6 color themes</b> + custom accent, <b>Test mode</b> sandbox (<code>A–D</code>), <b>3D Map Studio</b>, QR Studio, lifecycle checks, claim flagging &amp; audit trail.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>📸 Direct Camera, Gallery &amp; Auto-Category</h4>
      On <i>“I found it”</i>, snap straight from the live camera or pick from gallery, paint over names/faces privately, and get instant category suggestions from photo &amp; text matching.
    </td>
    <td width="50%" valign="top">
      <h4>📬 Thank-You Stamp Cards &amp; Direct Recovery</h4>
      Finders can reply privately to a Lost case without posting a duplicate. After handover, owners send a flippable <b>thank-you stamp card</b> saved to the finder’s album.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <h4>🖨️ Printable Posters &amp; 8-Tag A4 QR Pack</h4>
      Export a theme-matched <b>1080×1520 PNG poster</b> with a scannable QR code from any open case—or generate an <b>8-tag starter pack</b> ready for one A4 print sheet.
    </td>
    <td width="50%" valign="top">
      <h4>⚡ Smart Duplicate Check &amp; Auto-Lifecycle</h4>
      Warns before posting if a matching opposite-kind case already exists. A daily cron sends <b>7-day reminders</b>, archives stale cases after <b>30 days</b>, and flags repeated wrong claims.
    </td>
  </tr>
</table>

<br />

<p align="center"><img src="docs/assets/divider.svg" alt="" width="100%" /></p>

<a id="tour"></a>
<img src="docs/assets/headings/tour.svg" alt="Tour" height="40" />

<img src="docs/assets/headings/tour-desktop-mobile.svg" alt="Desktop &amp; Mobile Experience" height="30" />

<table>
  <tr>
    <td width="73%" align="center" valign="bottom">
      <img src="docs/screenshots/hero-desktop.png" alt="UnLost Desktop Hero" width="100%" />
      <br /><sub><b>Desktop (1280×800)</b> — Ambient teal-to-ember hero, instant keyword &amp; photo search, direct reporting</sub>
    </td>
    <td width="27%" align="center" valign="bottom">
      <img src="docs/screenshots/mobile-hero.png" alt="UnLost Mobile Hero" width="100%" />
      <br /><sub><b>Mobile (390×844)</b> — Safe-area aware, fast first paint &amp; thumb-ready actions</sub>
    </td>
  </tr>
</table>

<br />

<a id="retrace-your-day--interactive-3d-campus-map"></a>
<img src="docs/assets/headings/tour-retrace.svg" alt="Retrace Your Day — Interactive 3D Campus Map" height="30" />

<p align="center">
  <img src="docs/screenshots/retrace-3d-map.png" alt="UnLost 3D Campus Map — Retrace Your Day" width="100%" />
  <br /><sub><b>WebGL 3D Campus Model</b> — Orbit, zoom, toggle Night/Top-down mode, pick buildings across Campus 1 &amp; Campus 2, and filter finds along your walking route.</sub>
</p>

<br />

<img src="docs/assets/headings/tour-verification.svg" alt="Private Verification &amp; Proactive QR Protection" height="30" />

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/how-it-works.png" alt="How UnLost Works" width="100%" />
      <br /><sub><b>Guided Case Story</b> — Only the front photo is public; the verifying detail stays server-side until proven.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/qr-tags.png" alt="UnLost QR Tags" width="100%" />
      <br /><sub><b>Zero-PII QR Stickers</b> — Instant anonymous scan alerts with 60s cooldown and one-tap kill switch.</sub>
    </td>
  </tr>
</table>

<br />

<img src="docs/assets/headings/tour-stamps.svg" alt="Thank-You Stamp Cards" height="30" />

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/stamp-card-front.png" alt="UnLost Thank-You Stamp Card Front" width="100%" />
      <br /><sub><b>Stamp Card — Front</b> — Perforated collectible stamp earned when a returned item is confirmed in <code>/desk#album</code>.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/stamp-card-back.png" alt="UnLost Thank-You Stamp Card Back" width="100%" />
      <br /><sub><b>Stamp Card — Flipped Note</b> — Click any stamp to flip it and read the owner’s private thank-you message &amp; location.</sub>
    </td>
  </tr>
</table>

<br />

<img src="docs/assets/headings/tour-reporting.svg" alt="Reporting, Starter QR Pack &amp; Privacy Policy" height="30" />

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/report-camera-gallery.png" alt="UnLost Report Form — Use camera and From gallery" width="100%" />
      <br /><sub><b>Camera + Gallery Reporting</b> — Side-by-side <i>Use camera</i> &amp; <i>From gallery</i> for found items, auto-suggested category, and duplicate check before posting.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/qr-starter-pack.png" alt="UnLost 8-Tag A4 QR Starter Pack" width="100%" />
      <br /><sub><b>8-Tag A4 QR Starter Pack</b> — Create tags for keys, charger, earbuds, bottle, calculator, ID card, wallet &amp; laptop bag in one click.</sub>
    </td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/privacy-page.png" alt="UnLost Privacy Policy" width="100%" />
  <br /><sub><b>Privacy Policy (<code>/privacy</code>)</b> — Clear breakdown of what stays private, what others see, and how accounts &amp; alerts work.</sub>
</p>

<br />

<img src="docs/assets/headings/tour-features.svg" alt="Feature Overview &amp; Editorial Finish" height="30" />

<p align="center">
  <img src="docs/screenshots/features-footer.png" alt="UnLost Features & Footer" width="100%" />
  <br /><sub>Every tool—semantic search, 3D retrace, WhatsApp case sharing, and thank-you stamp albums—under one roof.</sub>
</p>

<br />

<p align="center"><img src="docs/assets/divider.svg" alt="" width="100%" /></p>

<a id="how-it-works"></a>
<img src="docs/assets/headings/how-it-works.svg" alt="How It Works" height="40" />

<p align="center">
  <img src="docs/assets/flow-diagram.svg" alt="UnLost End-to-End Recovery Flow" width="100%" />
</p>

1. **Report in under a minute:** Add a front photo (auto-compressed in browser), rough time, and campus zones.
2. **Smart matching &amp; alerts:** SQL composite indexes pre-filter candidates and trigger instant in-app + **Web Push** alerts.
3. **Private claim &amp; pickup pass:** Claimants answer the hidden clue (up to **3 attempts**). Once approved, a **single-use pickup code** and desk location unlock privately.
4. **Close the loop:** Confirming handover marks the item **Returned** atomically and unlocks a collectible **thank-you stamp** for the finder.

<br />

<a id="architecture"></a>
<img src="docs/assets/headings/architecture.svg" alt="Architecture" height="40" />

<p align="center">
  <img src="docs/assets/architecture.svg" alt="UnLost System Architecture" width="100%" />
</p>

<br />

<a id="admin-command-control"></a>
<img src="docs/assets/headings/admin.svg" alt="Admin Command Control" height="40" />

<table>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/admin-gate.png" alt="UnLost Admin Restricted Gate" width="100%" />
      <br /><sub><b>Restricted Access Gate</b> — Server-side RBAC, <code>noindex</code>, zero authorized emails exposed in HTML or JS bundles.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/admin-overview.png" alt="UnLost Admin Overview" width="100%" />
      <br /><sub><b>Command Control</b> — Live D1 KPIs, <b>Test mode</b> launcher, live switches strip, presets, 3D Map Studio, QR Studio &amp; tab counts.</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/admin-settings-banner.png" alt="UnLost Admin Settings and Banner Controls" width="100%" />
      <br /><sub><b>Full-Site Settings &amp; Banner</b> — Sub-tabs for themes, copy, section visibility, rules, AI thresholds, tickers &amp; left-rule announcement banner preview.</sub>
    </td>
    <td width="50%" align="center" valign="top">
      <img src="docs/screenshots/admin-actions.png" alt="UnLost Admin Presets and Quick Testing Actions" width="100%" />
      <br /><sub><b>Presets &amp; Sandbox Testing</b> — Toggle presets on/off, seed or reset <b>Test mode</b> without touching live data, and run reminder/archive checks.</sub>
    </td>
  </tr>
</table>

- **Isolated Test Mode Sandbox:** Dedicated D1 database (`unlost-admin-sandbox`) lets admins switch between test users **`A`**, **`B`**, **`C`**, and **`D`** to run full lost/found/claim/stamp flows—plus sandbox-only seeding and one-click reset—without ever touching live student records.
- **Full-Site Theme &amp; Copy Controls:** Switch between **6 zero-flash SSR color themes** (*Petrol*, *Obsidian*, *Sapphire*, *Emerald*, *Plum*, *Charcoal*) plus custom accent override, executive left-rule announcement banner, maintenance page, section visibility toggles, and instant Evidence Dossier case previews.
- **Live 3D Map Studio:** Click any building in the real 3D WebGL scene to **relocate (`X/Y/Z`), resize, rotate, rename, reassign zones, hide/restore**, or drop new **buildings, domes, kiosks, trees, street lamps, benches, and beacon pins**—saved straight to D1 and pushed live.
- **Lifecycle, Flagging &amp; Backups:** Daily cron reminders (`7 days`) and auto-archive (`30 days`), repeated wrong-claim flagging (`2+` rejections), single-report delete with confirmation, bulk edit/delete, CSV/JSON backups, and full **`admin_audit`** log.

<br />

<p align="center"><img src="docs/assets/divider.svg" alt="" width="100%" /></p>

<a id="security--privacy"></a>
<img src="docs/assets/headings/security.svg" alt="Security &amp; Privacy" height="40" />

| Layer | Guarantee |
| :--- | :--- |
| **Institute Auth** | RS256 Google ID-token verification against Google JWKS; enforces `aud`, `iss`, `exp`, `iat`, `email_verified`, `google.com`, and `@iiitm.ac.in`, with one-time JWK refresh on key rotation. Sessions stored solely as **SHA-256 hashes** in `HttpOnly; SameSite=Lax; Secure` cookies. |
| **Edge Security Wall** | `HSTS`, `nosniff`, `X-Permitted-Cross-Domain-Policies: none`, `COOP: same-origin-allow-popups`, `Referrer-Policy`, `Permissions-Policy`, `X-Frame-Options: DENY` + `frame-ancestors 'none'` + `CORP: same-origin` on `/admin` &amp; `/api/*`, `X-Robots-Tag: noindex`, and global `500` error masking. |
| **CSRF, Upload &amp; SSRF** | Cross-site mutating requests blocked (`403`) via `Sec-Fetch-Site` &amp; `Origin`; **1.2 MB** body limit (`413`) including chunked streams; strict JSON validation (`400`); **JPEG magic-byte (`FF D8 FF`)** upload verification; Web Push **official-host SSRF allowlist**. |
| **Abuse &amp; Zero-Leak Privacy** | D1 fixed-window rate limits on every route + per-claim pickup-code lockout (`10 / 10 min`) + QR lookup throttling; atomic D1 `batch` handover &amp; report delete; CSV formula escaping; hidden clues &amp; admin emails never leak to clients. |

<br />

<a id="tech-stack"></a>
<img src="docs/assets/headings/tech-stack.svg" alt="Tech Stack" height="40" />

| Category | Technologies |
| :--- | :--- |
| **Frontend** | Next.js App Router (`vinext` + Vite 8), React 19, TypeScript, Tailwind CSS |
| **3D &amp; ML** | Three.js (WebGL2), GLTF campus assets, client-side MobileCLIP-S0 embeddings |
| **Backend &amp; DB** | Cloudflare Workers, Cloudflare D1 (SQLite), Drizzle ORM, optional R2 storage |
| **Auth &amp; Push** | Firebase Google Auth (server-verified JWTs), Web Crypto ES256 VAPID Push, optional Resend API |
| **Testing &amp; Ops** | Strict `tsc`, Wrangler 4, isolated D1 E2E test suites (`test:admin`, `test:recovery`) |

<br />

<a id="developers"></a>
<img src="docs/assets/headings/developers.svg" alt="Developers" height="40" />

```bash
git clone https://github.com/kum4rexh/UnLost.git
cd UnLost
npm install
cp .dev.vars.example .dev.vars   # optional: VAPID / Resend keys
npm run dev
```

<details>
<summary><b>🧪 Tests, Build, Deploy &amp; Project Tree</b></summary>

<br />

```bash
# Typecheck & verification suites
npx tsc --noEmit
npm run test:auth             # RS256 token checks, JWK rotation & all rejection reasons
node tests/campus-map.mjs     # 1,122+ campus routes & zone matching
npm run test:admin            # Isolated D1 E2E suite for /admin & RBAC
npm run test:recovery         # 6 E2E suites covering full handover flows

# Build & deploy to Cloudflare Workers
npm run build
npx wrangler deploy --config dist/server/wrangler.json

# Live health check
curl https://unlost.abv-iiitm.workers.dev/api/health
```

```text
├── app/
│   ├── page.tsx              # Main landing, smart search, cases, 3D map & stories
│   ├── desk/                 # Personal desk: alerts, reports, claims, codes, stamps
│   ├── tags/ & t/[token]/    # Printable QR stickers & zero-PII scan page
│   ├── admin/                # Command Control & live 3D Map Studio
│   ├── privacy/              # Privacy policy
│   └── api/                  # auth, items, claims, search, qr, push, config, admin, health
├── components/               # UI modules, CampusMap, HeroDeck, HoloCard, CaseSheet, ReportForm
├── db/                       # Drizzle ORM schema & D1 binding
├── lib/                      # Auth, CLIP matching, push crypto, rate limiter, live config, 3D scene
├── worker/                   # Edge security headers, CSRF & payload guards
├── docs/                     # Brand assets, SVG diagrams & live screenshots
└── tests/                    # Routing + isolated D1 E2E suites
```

</details>

---

<a id="team-kinetix"></a>
<img src="docs/assets/headings/team.svg" alt="Team Kinetix" height="40" />

<div align="center">

<br />

<table>
  <tr>
    <td align="center" width="220">
      <a href="https://github.com/kum4rexh">
        <img src="https://github.com/kum4rexh.png" width="84" height="84" alt="Kumaresh" /><br /><br />
        <b>Kumaresh</b>
      </a><br />
      <sub><code>@kum4rexh</code></sub>
    </td>
    <td align="center" width="220">
      <a href="https://github.com/komals21010-hub">
        <img src="https://github.com/komals21010-hub.png" width="84" height="84" alt="Komal Sharma" /><br /><br />
        <b>Komal Sharma</b>
      </a><br />
      <sub><code>@komals21010-hub</code></sub>
    </td>
  </tr>
</table>

<br />

<img src="docs/assets/unlost-lockup.png" alt="UnLost Wordmark" width="210" />

<br />

<sub><b>Every item gets home.</b> &nbsp;·&nbsp; ABV-IIITM Gwalior &nbsp;·&nbsp; <a href="https://unlost.abv-iiitm.workers.dev/">Live App</a> &nbsp;·&nbsp; <a href="https://unlost.abv-iiitm.workers.dev/privacy">Privacy Policy</a></sub>

<br />
<br />

<a href="https://github.com/kum4rexh/UnLost/stargazers">
  <img src="https://img.shields.io/badge/⭐%20STAR%20THIS%20REPO-SUPPORT%20TEAM%20KINETIX-f59e0b?style=for-the-badge&labelColor=1c1710" alt="Star on GitHub" />
</a>

</div>

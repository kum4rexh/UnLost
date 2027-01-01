// Comprehensive E2E test for /api/admin, /api/config, RBAC, CRUD, Map Studio, QR Studio, Backup & Reset.
// Runs against a local dev server started with VITE_CAMPUSFIX_TEST=1.
import assert from "node:assert/strict";

export async function checkAdmin(port) {
  const BASE = `http://127.0.0.1:${port}`;
  async function req(path, opts = {}, cookie = "") {
    const headers = { ...(opts.headers || {}) };
    if (opts.body && !headers["Content-Type"]) headers["Content-Type"] = "application/json";
    if (cookie) headers.cookie = cookie;
    const res = await fetch(`${BASE}${path}`, { ...opts, headers });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* non-json */ }
    return { status: res.status, headers: res.headers, text, json };
  }
  async function signInDemo(email) {
    const res = await req("/api/auth", { method: "POST", body: JSON.stringify({ demo: email }) });
    assert.equal(res.status, 200, `Demo sign-in failed for ${email}: ${res.text}`);
    return (res.headers.get("set-cookie") || "").split(";")[0];
  }
  // 1. Unauthenticated guards
  assert.equal((await req("/api/admin")).status, 401, "Signed-out GET /api/admin must be 401");
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "reset-settings" }) })).status, 401);
  assert.equal((await req("/api/config")).status, 200, "GET /api/config must be 200");
  assert.equal((await req("/admin")).status, 200, "GET /admin must be 200");

  // 2. Non-admin @iiitm.ac.in account strictly blocked
  const studentCookie = await signInDemo("bcs_2025999@iiitm.ac.in");
  assert.equal((await req("/api/admin", {}, studentCookie)).status, 403, "Student GET /api/admin must be 403");
  assert.equal(
    (await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "clear-data", scope: "products", confirm: true }) }, studentCookie)).status,
    403,
    "Student POST /api/admin must be 403"
  );

  // 3. Admin account #1 (bcs_2026052@iiitm.ac.in)
  const adminCookie = await signInDemo("bcs_2026052@iiitm.ac.in");
  const testPath = "/api/admin/sandbox?actor=a&resource=auth";
  assert.equal((await req(testPath)).status,401);
  assert.equal((await req(testPath,{},studentCookie)).status,403);
  async function simulate(actor, resource, body, method = body ? "POST" : "GET", expected = 200) {
    const result = await req(`/api/admin/sandbox?actor=${actor}&resource=${resource}`, {method, body:JSON.stringify(body)},adminCookie);
    assert.equal(result.status,expected,result.text.slice(0,250));
    return result.json;
  }
  await simulate("a","start",{});
  await simulate("unknown","auth",undefined,"GET",400);
  await simulate("a","admin",{},"POST",404);
  assert.equal((await simulate("a","auth")).email,"asha@test.invalid");
  const loss = await simulate("a","items",{kind:"Lost",category:"earbuds",title:"Test earbuds",zones:["library"],date:"2026-12-31",timeApprox:"03:10 PM"});
  const detail = "items&id="+loss.id;
  assert.equal((await req("/api/items?id="+loss.id,{},adminCookie)).status,404);
  await simulate("b","claims",{action:"found",reportId:loss.id,answer:"Blue case",pickupPoint:"Library"});
  assert.equal((await simulate("c",detail)).claims.length,0);
  assert.equal((await simulate("b","items&mine=1")).reports.length,0);
  assert.ok((await simulate("a","inbox")).some(n=>n.reportId===loss.id));
  const {id} = (await simulate("a",detail)).claims[0];
  await simulate("a","claims",{id,action:"approve"},"PATCH");
  const code = (await simulate("a",detail)).claims[0].pickupCode;
  assert.ok(code);
  assert.equal((await simulate("b",detail)).claims[0].pickupCode,undefined);
  await simulate("b","claims",{id,action:"check-code",code},"PATCH");
  await simulate("a","claims",{id,action:"confirm"},"PATCH");
  assert.equal((await simulate("b",detail)).item.status,"Returned");
  await simulate("a","stamps",{claimId:id,note:"Thanks"});
  assert.equal((await simulate("b","stamps")).length,1);
  assert.equal((await req("/api/auth",{},adminCookie)).json.team,true);
  console.log("PASS isolated admin accounts, access checks, private handover and stamp");
  const overview = await req("/api/admin", {}, adminCookie);
  assert.equal(overview.status, 200, `Admin GET failed: ${overview.text}`);
  assert.equal(overview.json.me, "bcs_2026052@iiitm.ac.in");
  assert.ok(overview.json.counts && typeof overview.json.counts.reports === "number");
  assert.ok(Array.isArray(overview.json.audit));

  // 4. Admin account #2 (bcs_2026049@iiitm.ac.in) also allowed
  const admin2Cookie = await signInDemo("bcs_2026049@iiitm.ac.in");
  assert.equal((await req("/api/admin", {}, admin2Cookie)).status, 200, "Second admin must also be 200");

  // 5. Save settings + 3D map transforms + custom 3D object -> reflected live in /api/config
  const saved = await req("/api/admin", {
    method: "POST",
    body: JSON.stringify({
      action: "save-settings",
      patch: {
        heroLines: ["Find it", "fast.", "Keep it", "private."],
        campusLabel: "ABV-IIITM Test",
        accentOverride: "#38bdf8",
        casesTitle: "Fresh Board",
        showRetrace: false,
        bannerEnabled: true,
        bannerText: "E2E Banner",
        bannerTone: "amber",
        bannerPlacement: "top",
        bannerLinkLabel: "Click",
        bannerLinkUrl: "javascript:alert(1)",
        mapPlaceTransforms: { library: { dx: 12, dy: 2, dz: -8, scale: 1.25, rotY: 15 } },
        mapCustomObjects: [
          { id: "obj-e2e-kiosk", kind: "kiosk", label: "E2E Kiosk", note: "test", zone: "library", group: "study", x: 120, y: 0, z: 40, w: 14, h: 12, d: 14, rotY: 0, scale: 1, color: "#ff4f24" },
        ],
      },
    }),
  }, adminCookie);
  assert.equal(saved.status, 200);
  const cfg1 = await req("/api/config");
  assert.equal(cfg1.json.settings.bannerText, "E2E Banner");
  assert.equal(cfg1.json.settings.campusLabel, "ABV-IIITM Test");
  assert.equal(cfg1.json.settings.accentOverride, "#38bdf8");
  assert.equal(cfg1.json.settings.casesTitle, "Fresh Board");
  assert.equal(cfg1.json.settings.showRetrace, false);
  assert.equal(cfg1.json.settings.bannerTone, "amber");
  assert.equal(cfg1.json.settings.bannerPlacement, "top");
  assert.equal(cfg1.json.settings.bannerLinkUrl, "");
  assert.equal(cfg1.json.settings.heroLines[0], "Find it");
  assert.equal(cfg1.json.settings.mapPlaceTransforms.library.scale, 1.25);
  assert.equal(cfg1.json.settings.mapCustomObjects.length, 1);

  // 6. Apply & turn off preset
  const preset = await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "apply-preset", presetId: "exam-rush" }) }, adminCookie);
  assert.equal(preset.status, 200);
  const afterExamRush = (await req("/api/config")).json.settings;
  assert.equal(afterExamRush.rateLimitReportsPerHour, 30);
  assert.equal(afterExamRush.bannerEnabled, true);
  const clearPreset = await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "clear-preset", presetId: "exam-rush" }) }, adminCookie);
  assert.equal(clearPreset.status, 200);
  const afterClear = (await req("/api/config")).json.settings;
  assert.equal(afterClear.rateLimitReportsPerHour, 12);
  assert.equal(afterClear.bannerEnabled, false);

  // 7. Category & Zone lifecycle
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "upsert-category", id: "e2e-wallet", label: "E2E Wallet", keywords: "wallet,purse" }) }, adminCookie)).status, 200);
  assert.ok((await req("/api/config")).json.categories.some((c) => c.id === "e2e-wallet"));
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "toggle-category", id: "e2e-wallet", enabled: false }) }, adminCookie)).status, 200);
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "delete-category", id: "e2e-wallet" }) }, adminCookie)).status, 200);

  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "upsert-zone", id: "e2e-lot", label: "E2E Lot", words: "lot,bike", isMain: true }) }, adminCookie)).status, 200);
  assert.ok((await req("/api/config")).json.zones.some((z) => z.id === "e2e-lot"));
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "delete-zone", id: "e2e-lot" }) }, adminCookie)).status, 200);

  // 8. Seed test data -> MUST go to Test Mode sandbox ONLY (live DB stays untouched)
  const beforeSeedLive = (await req("/api/admin", {}, adminCookie)).json.counts.reports;
  const seed = await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "seed-test-data" }) }, adminCookie);
  assert.equal(seed.status, 200);
  assert.equal(seed.json.target, "sandbox");
  assert.equal(seed.json.added, 4);
  assert.ok(seed.json.testCounts.reports >= 4);
  const afterSeedLive = (await req("/api/admin", {}, adminCookie)).json.counts.reports;
  assert.equal(afterSeedLive, beforeSeedLive, "seed-test-data must never write into live DB");

  // Sandbox reset requires confirm:true and leaves live DB untouched
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "reset-test-data", confirm: false }) }, adminCookie)).status, 400);
  assert.equal((await req("/api/admin/sandbox?resource=reset&actor=a", { method: "POST", body: JSON.stringify({ confirm: false }) }, adminCookie)).status, 400);
  const resetTest = await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "reset-test-data", confirm: true }) }, adminCookie);
  assert.equal(resetTest.status, 200);
  assert.equal(resetTest.json.testCounts.reports, 0);
  assert.equal(resetTest.json.testCounts.claims, 0);
  assert.equal(resetTest.json.testCounts.qrTags, 0);

  // Direct sandbox seed + reset routes work cleanly
  const sbSeed = await req("/api/admin/sandbox?resource=seed&actor=a", { method: "POST", body: JSON.stringify({}) }, adminCookie);
  assert.equal(sbSeed.status, 200);
  assert.equal(sbSeed.json.added, 4);
  assert.equal(sbSeed.json.counts.reports, 4);
  const sbReset = await req("/api/admin/sandbox?resource=reset&actor=a", { method: "POST", body: JSON.stringify({ confirm: true }) }, adminCookie);
  assert.equal(sbReset.status, 200);
  assert.equal(sbReset.json.counts.reports, 0);

  // clear-data confirm guard on live DB
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "clear-data", scope: "seeded", confirm: false }) }, adminCookie)).status, 400, "clear-data without confirm must 400");
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "clear-data", scope: "seeded", confirm: true }) }, adminCookie)).status, 200);

  // 9. QR Studio lifecycle + batch starter pack + lifecycle check
  const batchQr = await req("/api/qr", { method: "POST", body: JSON.stringify({ action: "batch-register", labels: ["Keys", "Charger", "Keys"] }) }, studentCookie);
  assert.equal(batchQr.status, 200);
  assert.equal(batchQr.json.created, 2);
  const batchQrDup = await req("/api/qr", { method: "POST", body: JSON.stringify({ action: "batch-register", labels: ["Keys", "Charger"] }) }, studentCookie);
  assert.equal(batchQrDup.status, 200);
  assert.equal(batchQrDup.json.created, 0);
  assert.equal(batchQrDup.json.skipped, 2);
  const lifecycle = await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "run-lifecycle" }) }, adminCookie);
  assert.equal(lifecycle.status, 200);
  assert.equal(typeof lifecycle.json.reminded, "number");
  assert.equal(typeof lifecycle.json.archived, "number");
  const qr = await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "create-tag", label: "E2E Tag" }) }, adminCookie);
  assert.equal(qr.status, 200);
  assert.ok(qr.json.tagCode && qr.json.token);
  const tags = (await req("/api/admin", {}, adminCookie)).json.tags;
  const createdTag = tags.find((t) => t.token === qr.json.token);
  assert.ok(createdTag);
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "toggle-tag", id: createdTag.id, active: false }) }, adminCookie)).status, 200);
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "delete-tag", id: createdTag.id }) }, adminCookie)).status, 200);

  // 10. Alert recipient validation
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "send-test-alert", target: "evil@gmail.com", title: "Bad" }) }, adminCookie)).status, 400);

  // 11. Export JSON + CSV + Restore config
  const exp = await req("/api/admin?view=export", {}, adminCookie);
  assert.equal(exp.status, 200);
  assert.ok(Array.isArray(exp.json.appSettings));
  const csv = await req("/api/admin?view=csv", {}, adminCookie);
  assert.equal(csv.status, 200);
  assert.ok(csv.text.startsWith("caseCode,kind,status,title,category,place,date,timeApprox,email,deskLocation,createdAt"));
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "restore-config", backup: exp.json }) }, adminCookie)).status, 200);

  // 12. Reset settings back to clean defaults
  assert.equal((await req("/api/admin", { method: "POST", body: JSON.stringify({ action: "reset-settings" }) }, adminCookie)).status, 200);
  assert.equal((await req("/api/config")).json.settings.bannerEnabled, false);

  // 13. Clean up test sessions
  await req("/api/auth", { method: "POST", body: JSON.stringify({ action: "signout" }) }, studentCookie);
  await req("/api/auth", { method: "POST", body: JSON.stringify({ action: "signout" }) }, admin2Cookie);
  // 14. Confirm full audit trail recorded actions
  const finalOverview = await req("/api/admin", {}, adminCookie);
  assert.ok(finalOverview.json.audit.length >= 10, `Expected >=10 audit log rows, got ${finalOverview.json.audit.length}`);
  console.log("PASS admin E2E: RBAC (401/403/200 both admins), live settings, 3D map transforms/objects, presets, categories, zones, seeding, bulk ops, QR studio, alert guard, JSON/CSV export, restore, reset, audit log");
}

// Run with npm run test:recovery. The runner provides an isolated local D1 database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

export async function checkRecovery(port) {
  const base = `http://127.0.0.1:${port}/api/`;
  const photo = "data:image/jpeg;base64," + readFileSync("public/items/earbuds.jpg").toString("base64");
  const imageVec = readFileSync("lib/studio-vectors.ts", "utf8").match(/"earbuds": "([^"]+)"/)[1];
  const client = () => {
    let cookie = "";
    return async (path, body, method = body ? "POST" : "GET", expected = 200) => {
      const res = await fetch(base + path, {
        method, headers: { cookie, "Content-Type": "application/json" }, body: JSON.stringify(body),
      });
      if (res.headers.has("set-cookie")) cookie = res.headers.get("set-cookie").split(";")[0];
      if (expected === "race") return res.status;
      if (res.status !== expected) assert.fail(`${method} ${path}: ${res.status} ${(await res.text()).slice(0, 240)}`);
      if (res.status === 204 || res.status >= 400) return;
      if (res.headers.get("content-type")?.includes("image/jpeg")) return (await res.arrayBuffer()).byteLength;
      return res.json();
    };
  };
  const guest = client(), finder = client(), owner = client(), other = client();
  assert.equal((await guest("auth")).demo, true);
  for (const [user, id] of [[finder,"2026052"], [owner,"2025999"], [other,"2026049"]]) {
    await user("auth", { demo: "bcs_" + id + "@iiitm.ac.in" });
    const {student} = await user("auth");
    assert.equal(student.roll, id.slice(-3));
    assert.match(student.branch, /BCS/);
    assert.ok(student.year);
  }
  await guest("items?mine=1", undefined, "GET", 401);
  const lost = {kind:"Lost", category:"earbuds", title:"Aqua earbuds", zones:["library","bh4"], date:"2026-12-31", timeApprox:"03:10 PM"};
  const found = {...lost, kind:"Found", photo, imageVec, hiddenClue:"Purple engraved anchor", deskLocation:"Desk QA1", zones:["bh4"], timeApprox:"03:25 PM"};
  const detail = (user, item) => user("items?id=" + item.id);
  const mine = user => user("items?mine=1");
  const remove = (user, item) => user("items?id=" + item.id, undefined, "DELETE", 204);
  const old = await owner("items", lost);
  await remove(owner, old);
  const [l, similar] = await Promise.all([owner("items",lost), owner("items",{...lost,title:"Second pair"})]);
  assert.equal(new Set([old,l,similar].map(x => x.caseCode)).size, 3);
  for (const key of [old.id, old.caseCode]) await guest("items?id=" + key, undefined, "GET", 404);
  assert.equal((await guest("items?id=" + l.caseCode)).item.id, l.id);
  const f = await finder("items", {...found, deskLocation:""});
  const alt = await other("items", {...found, title:"Other pair"});
  assert.ok((await owner("inbox")).some(n => n.reportId === f.id && n.kind === "match"));
  assert.ok(await guest("items?photo=" + f.id));
  assert.ok((await owner("search",{photoVec:imageVec,zone:"bh4",kind:"Found"})).some(x => x.id === f.id && x.byPhoto));
  assert.ok((await finder("search",{zone:"bh4",kind:"Lost"})).some(x => x.id === l.id));
  console.log("PASS profiles, immutable links, concurrent reports, matching alerts, filters and photos");

  const claim = {reportId:f.id, answer:"Purple anchor on bottom", lostReportId:l.id};
  const once = async (...requests) => assert.deepEqual((await Promise.all(requests)).sort(), [200,409]);
  const submit = () => owner("claims",claim,"POST","race");
  await once(submit(), submit());
  await other("claims",{reportId:f.id,answer:"Silver logo"});
  await owner("claims",{...claim,reportId:alt.id});
  const d = await detail(finder,f);
  const c = d.claims.find(x => x.answer === claim.answer);
  const second = d.claims.find(x => x.id !== c.id);
  const altClaim = (await detail(owner,alt)).claims[0];
  assert.equal(d.hiddenClue,found.hiddenClue);
  assert.equal(c.mentions.length,2);
  assert.equal(c.student.roll,"999");
  assert.equal((await detail(owner,f)).claims.length,1);
  assert.ok((await finder("inbox")).some(n => n.kind === "claim"));
  const action = (user,action,extra = {},status = 200) => user("claims",{id:c.id,action,...extra},"PATCH",status);
  await action(finder,"request-photo");
  assert.equal((await detail(owner,f)).claims[0].status,"NeedsPhoto");
  await action(owner,"add-photo",{photo});
  assert.ok(await finder("claims?evidence=" + c.id));
  await guest("claims?evidence=" + c.id, undefined, "GET", 404);
  await action(finder,"approve",{},409);
  assert.equal((await detail(owner,f)).claims[0].pickupCode,undefined);
  await finder("items",{id:f.id,deskLocation:found.deskLocation},"PATCH");
  await action(finder,"approve");
  const pass = (await detail(owner,f)).claims[0], code = pass.pickupCode;
  assert.ok(code);
  assert.equal(pass.deskLocation,found.deskLocation);
  for (const view of [await detail(guest,f),await detail(other,f)]) {
    for (const value of [code,found.hiddenClue,claim.answer,found.deskLocation,"@iiitm"]) assert.ok(!JSON.stringify(view).includes(value));
  }
  await action(finder,"approve",{id:second.id},409);
  await action(other,"approve",{id:altClaim.id},409);
  await finder("items",{id:f.id,deskLocation:"New counter"},"PATCH");
  assert.equal((await detail(owner,f)).claims[0].deskLocation,"New counter");
  assert.ok((await owner("inbox")).some(n => n.body.includes("New counter")));
  await action(owner,"confirm",{},409);
  await action(finder,"check-code",{code:"BAD"},400);
  const check = () => action(finder,"check-code",{code},"race");
  await once(check(),check());
  await action(finder,"check-code",{code},409);
  assert.equal((await detail(owner,f)).claims[0].pickupCode,undefined);
  assert.equal((await owner("inbox")).filter(n => n.title === "Your code checked out").length,1);
  await once(action(owner,"confirm",{},"race"),action(owner,"confirm",{},"race"));
  await action(finder,"check-code",{code},409);
  for (const item of [l,f]) {
    const view = await detail(owner,item);
    assert.equal(view.item.status,"Returned");
    assert.equal(view.events.filter(e => e.note === "Back with its owner").length,1);
  }
  assert.equal((await detail(owner,similar)).item.status,"Open");
  assert.equal((await detail(other,f)).claims[0].status,"Rejected");
  assert.equal((await detail(owner,alt)).claims[0].status,"Rejected");
  assert.equal((await detail(owner,alt)).item.status,"Open");
  await owner("claims",{...claim,reportId:alt.id},"POST",409);
  assert.ok(!(await owner("search",{q:"Aqua earbuds"})).some(x => x.id === f.id));
  await finder("items",{id:f.id,deskLocation:"Too late"},"PATCH",409);
  const raceLoss = await owner("items",{...lost,title:"Two simultaneous approvals"});
  const left = await finder("items",found), right = await other("items",found);
  for (const item of [left,right]) {
    await owner("claims",{...claim,reportId:item.id,lostReportId:raceLoss.id});
  }
  const [leftClaim,rightClaim] = await Promise.all([detail(owner,left),detail(owner,right)]);
  await once(action(finder,"approve",{id:leftClaim.claims[0].id},"race"),
    action(other,"approve",{id:rightClaim.claims[0].id},"race"));
  const passes = await Promise.all([detail(owner,left),detail(owner,right)]);
  assert.equal(passes.filter(v => v.claims[0].pickupCode).length,1);
  console.log("PASS clues, evidence, approval, pickup updates, double submissions, linked reports, confirmation and timeline");

  const stamp = {claimId:c.id,note:"Test thanks"};
  await owner("stamps",stamp);
  await owner("stamps",stamp,"POST",409);
  assert.ok((await finder("stamps")).some(x => x.note === stamp.note));
  const n = (await owner("inbox"))[0];
  await owner("inbox",{id:n.id},"PATCH");
  assert.ok((await owner("inbox")).find(x => x.id === n.id).read);
  await owner("inbox",{},"PATCH");
  assert.ok((await owner("inbox")).every(x => x.read));
  const retry = await finder("items",{...found,title:"Retry test"});
  const attempt = {reportId:retry.id,answer:"Test answer"};
  for (let i = 0; i < 3; i++) {
    await other("claims",attempt);
    const current = (await detail(finder,retry)).claims.find(x => x.status === "Pending");
    await action(finder,"reject",{id:current.id});
  }
  await other("claims",attempt,"POST",429);
  assert.equal((await mine(other)).claims.filter(x => x.id === retry.id).length,1);
  assert.equal((await detail(other,retry)).claims.length,3);
  const misc = {...lost,category:"other",title:"Blue lunch bag",zones:["temple"]};
  await owner("items",misc);
  assert.equal((await finder("items",{...found,...misc,kind:"Found",imageVec:""})).matches,1);
  assert.equal((await finder("items",{...found,...misc,kind:"Found",imageVec:"",title:"Green scarf"})).matches,0);
  console.log("PASS stamps, inbox, three-claim limit, desk deduplication, and fallback matching");

  await owner("qr",{action:"register",label:"QA headphones"});
  const [tag] = await owner("qr"), lookup = () => guest("qr?token=" + tag.token);
  assert.ok((await lookup()).active && !JSON.stringify(await lookup()).includes("@"));
  const alert = {action:"alert",token:tag.token,location:"Found near the library"};
  await guest("qr",alert);
  assert.equal((await owner("inbox"))[0].kind,"tag");
  assert.equal((await owner("qr"))[0].scans[0].location,alert.location);
  await guest("qr",alert,"POST",429);
  await owner("qr",{id:tag.id,active:false},"PATCH");
  assert.equal((await lookup()).active,false);
  await guest("qr",alert,"POST",403);
  await owner("qr",{id:tag.id,active:true},"PATCH");
  assert.ok((await lookup()).active);
  const survey = {action:"survey",item:"QA bottle",groups:3,recovery:"Same day"};
  await owner("pilot",survey);
  await owner("pilot",{...survey,groups:5});
  assert.equal((await owner("pilot")).survey.groups,5);
  const start = {action:"start",n:11,item:"earbuds"};
  const rank = {action:"rank",n:11,query:"earbud",target:"UL-015",textVec:imageVec};
  const row = async () => (await guest("pilot")).cases.find(a => a.n === 11);
  await finder("pilot",rank,"POST",409);
  await finder("pilot",start);
  const started = (await row()).started;
  await finder("pilot",{...rank,started});
  await finder("pilot",{action:"finish",n:11,outcome:"returned"});
  assert.ok((await row()).clipRank > 0 && (await row()).returned);
  await finder("pilot",{...start,item:"keys"});
  await finder("pilot",{...rank,started},"POST",409);
  const fresh = await row();
  for (const k of ["query","target","outcome"]) assert.equal(fresh[k],"");
  for (const k of ["clipRank","keywordRank","returned"]) assert.equal(fresh[k],null);
  await finder("pilot",{action:"reset",n:11});
  assert.equal((await row()).started,null);
  for (const outcome of ["wrong","unresolved","returned"]) {
    await finder("pilot",{...start,n:1});
    await finder("pilot",{action:"finish",outcome,n:1});
    assert.equal((await guest("pilot")).cases[0].outcome,outcome);
    await finder("pilot",{action:"reset",n:1});
  }
  for (const zone of ["pocketb", "director", "faculty", "houses", "road", "mdp", "guest"]) {
    const report = await finder("items", {...found, title: "Location test " + zone, zones: [zone]});
    const results = await owner("search", {zone, kind: "Found"});
    assert.ok(results.some(item => item.id === report.id && item.zones.includes(zone)), zone);
  }
  console.log("PASS reporting and filtering in all seven new zones");
  const original = await owner("items",{...lost,title:"Direct recovery"});
  const count = (await mine(finder)).reports.length;
  const reply = {action:"found",reportId:original.id,answer:"In a teal case",pickupPoint:"Library counter"};
  await finder("claims",reply);
  await finder("claims",reply,"POST",409);
  assert.equal((await mine(finder)).reports.length,count);
  assert.equal((await detail(guest,original)).claims.length,0);
  const offer = (await detail(owner,original)).claims[0];
  assert.equal(offer.deskLocation,reply.pickupPoint);
  const update = (user,action,status=200,code) => user("claims",{id:offer.id,action,code},"PATCH",status);
  await update(finder,"approve",403);
  await update(owner,"approve");
  const pin = (await detail(owner,original)).claims[0].pickupCode;
  assert.ok(pin);
  assert.equal((await detail(finder,original)).claims[0].pickupCode,undefined);
  await update(owner,"check-code",403,pin);
  await update(owner,"confirm",409);
  await update(finder,"check-code",200,pin);
  await update(finder,"confirm",403);
  await update(owner,"confirm");
  assert.equal((await detail(finder,original)).item.status,"Returned");
  await owner("stamps",{claimId:offer.id,note:"Direct thanks"});
  assert.ok((await finder("stamps")).some(x => x.note === "Direct thanks"));
  console.log("PASS private finder response, no duplicate listing, pickup and stamp");
  await owner("auth",{action:"signout"});
  assert.equal((await owner("auth")).email,"");
  console.log("PASS QR creation, scans, cooldown, revocation, survey, pilot, stale results and logout");
}

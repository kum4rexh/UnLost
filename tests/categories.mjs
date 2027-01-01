import assert from "node:assert/strict";
import { photoCategory, titleCategory } from "../lib/detect-category";
import { STUDIO_VECTORS } from "../lib/studio-vectors";
import { CATEGORIES } from "../lib/campus";

const categories = CATEGORIES.map(c => ({...c, keywords:[]}));
for (const [id, vector] of Object.entries(STUDIO_VECTORS)) {
  assert.equal(await photoCategory(vector,categories),id);
}
assert.equal(await photoCategory("",categories),"");
assert.equal(titleCategory("Blue device",categories),"");
assert.equal(titleCategory("Case for keys and earbuds",categories),"");
assert.equal(titleCategory("Silver keys",categories),"keys");
assert.equal(titleCategory("My sipper",categories),"bottle");
assert.equal(titleCategory("Silver keys",categories.filter(c=>c.id!=="keys")),"");
assert.equal(titleCategory("Wallet",[{id:"custom",label:"Purse",keywords:["wallet"]}]),"custom");
console.log("PASS studio images, description fallback, ambiguity, disabled and custom categories");

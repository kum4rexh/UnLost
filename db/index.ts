import { database } from "../lib/test-context";
import { drizzle } from "drizzle-orm/d1";
import * as schema from "./schema";

export function getDb() {
  const db = database();
  if (!db) {
    throw new Error(
      "Cloudflare D1 binding `DB` is unavailable. Check the `d1_databases` binding in wrangler.jsonc before using the database."
    );
  }

  return drizzle(db, { schema });
}

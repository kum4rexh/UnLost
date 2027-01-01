import { AsyncLocalStorage } from "node:async_hooks";
import { env } from "cloudflare:workers";

// Never change global bindings or the admin's session. Concurrent live requests
// must keep using the live database while a simulated request is running.
export const testContext = new AsyncLocalStorage<{ db: D1Database; email: string; id: string }>();
export const database = () => testContext.getStore()?.db ?? env.DB;

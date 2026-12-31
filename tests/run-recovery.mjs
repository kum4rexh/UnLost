// Keep the app's Firebase settings, cookies and database completely separate from these tests.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { constants, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { checkRecovery } from "./recovery.mjs";

const host = "127.0.0.1";
const sandbox = mkdtempSync(join(tmpdir(), "campusfix-recovery-"));
let dev;
try {
  for (const file of ["app", "components", "db", "lib", "scripts", "worker", "public", "hooks", "vendor",
    "vite.config.ts", "next.config.ts", "postcss.config.mjs", "tsconfig.json", "package.json", "node_modules"]) {
    cpSync(file, join(sandbox, file), {
      recursive: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE,
      filter: path => !path.startsWith("node_modules/.vite"),
    });
  }
  writeFileSync(join(sandbox, ".dev.vars"), "ADMIN_EMAILS=bcs_2026052@iiitm.ac.in,bcs_2026049@iiitm.ac.in\n");
  writeFileSync(join(sandbox, "lib/firebase-config.ts"),
    'export const firebaseConfig = { apiKey: "", authDomain: "", projectId: "" };\nexport const firebaseReady = false;\n');
  const server = join(sandbox, "lib/server.ts");
  writeFileSync(server, readFileSync(server, "utf8")
    .replace("campusfix_session", "campusfix_test_session")
    .replace(/export const canMail = .*/, "export const canMail = () => false;"));

  const socket = createServer().listen(0, host);
  await once(socket, "listening");
  const {port} = socket.address();
  await new Promise(resolve => socket.close(resolve));
  dev = spawn(process.execPath, ["scripts/run-framework.mjs", "dev", "--port", String(port), "--hostname", host], {
    cwd: sandbox, stdio: ["ignore", "ignore", "inherit"],
    env: { ...process.env, VITE_CAMPUSFIX_TEST: "1", RESEND_API_KEY: "", MAIL_FROM: "" },
  });
  const deadline = Date.now() + 60000;
  while (true) {
    if (dev.exitCode !== null || Date.now() > deadline) throw new Error("Test server did not start");
    const response = await fetch(`http://${host}:${port}/api/auth`).catch(() => null);
    if (response?.ok && (await response.json()).demo) break;
    await delay(300);
  }
  await checkRecovery(port);
} finally {
  if (dev && dev.exitCode === null) {
    const exited = once(dev, "exit");
    dev.kill("SIGTERM");
    await exited;
  }
  rmSync(sandbox, { recursive: true, force: true });
}

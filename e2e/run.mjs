// Browser smoke runner.
//   npm run e2e                      → every suite, in order, against http://localhost:3000
//   npm run e2e -- p1 p2             → only those suites
//   E2E_BASE_URL=… E2E_SHOTS=… npm run e2e
//   E2E_KEEP_DATA=1 npm run e2e      → keep the e2e-* articles afterwards
// After a run against a local app the articles the suites created are removed
// (npm run e2e:clean), so they never fill the home page of the dev database.
// Needs a running app with the fixture accounts (npm run db:seed:fixtures) and
// the demo articles (npm run db:seed:demo). Exit code 1 if any scenario fails.
// The paywall / plan suites (reading, review, discovery, p1, p2, points) expect
// the paid mode: start the app with ACCESS_MODE=paid before running them.
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { pathToFileURL } from "node:url";

import { launch } from "./harness.mjs";

const ALL = ["editor", "review", "reading", "discovery", "p1", "p2", "legal", "fx", "points", "hardening"];
const base = (process.env.E2E_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const shots = process.env.E2E_SHOTS ?? join(tmpdir(), "vtn-e2e-shots");
const requested = process.argv.slice(2);
const unknown = requested.filter((s) => !ALL.includes(s));
if (unknown.length) {
  console.error(`unknown suite(s): ${unknown.join(", ")}; available: ${ALL.join(", ")}`);
  process.exit(2);
}
const suites = requested.length ? ALL.filter((s) => requested.includes(s)) : ALL;

try {
  const res = await fetch(base, { redirect: "manual" });
  await res.arrayBuffer();
} catch {
  console.error(`${base} is not reachable; start the app first (npm run dev / npm start).`);
  process.exit(2);
}

let failed = 0;
for (const suite of suites) {
  const browser = await launch({ base, shots });
  console.log(`\n## ${suite}`);
  try {
    const { default: run } = await import(pathToFileURL(join(import.meta.dirname, "suites", `${suite}.mjs`)).href);
    await run(browser);
  } catch (e) {
    browser.results.push(`FAIL  suite aborted: ${e.message}`);
  } finally {
    await browser.close();
  }
  console.log(browser.results.join("\n"));
  failed += browser.results.filter((r) => r.startsWith("FAIL")).length;
}
const local = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(base).hostname);
if (local && !process.env.E2E_KEEP_DATA) {
  console.log("\n## clean-up");
  const clean = spawnSync("npm run --silent e2e:clean", { cwd: join(import.meta.dirname, ".."), stdio: "inherit", shell: true });
  if (clean.status !== 0) console.log("clean-up failed; run `npm run e2e:clean` by hand.");
}
console.log(`\n${failed ? `${failed} scenario(s) failed` : "all scenarios passed"}; screenshots: ${shots}`);
process.exitCode = failed ? 1 : 0;

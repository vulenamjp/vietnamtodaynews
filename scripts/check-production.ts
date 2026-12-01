import "./load-env";

import { checkProductionReadiness } from "@/server/ops/readiness";

/**
 * `npm run check:prod` — go/no-go check of the environment before a
 * production deploy (see docs/runbook.md). Exit code 1 while any blocker is open.
 */
const items = checkProductionReadiness(process.env);
const mark = { blocker: "BLOCKER", warning: "WARN   ", ok: "OK     " } as const;
for (const item of items) console.log(`${mark[item.level]}  ${item.key}: ${item.message}`);
const blockers = items.filter((item) => item.level === "blocker").length;
console.log(blockers ? `\n${blockers} blocker(s): not ready for production.` : "\nNo blockers.");
process.exitCode = blockers ? 1 : 0;

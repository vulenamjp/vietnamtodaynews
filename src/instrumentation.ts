/**
 * Starts the background job runner when a Node.js server instance boots.
 * Skipped during `next build` and in the edge runtime.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || process.env.NEXT_PHASE === "phase-production-build") return;
  if (process.env.JOBS_DISABLED === "true") return;
  const { startJobRunner } = await import("@/server/jobs/runner");
  startJobRunner();
}

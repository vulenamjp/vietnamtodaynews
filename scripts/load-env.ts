/**
 * Loads `.env.local` / `.env` for CLI scripts (Next.js does this for the app).
 * Variables already set in the shell win, so CI and operators can override.
 */
for (const file of [".env.local", ".env"]) {
  try {
    process.loadEnvFile(file);
  } catch {
    // File absent: nothing to load.
  }
}

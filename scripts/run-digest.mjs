#!/usr/bin/env node
/**
 * Localhost trigger for the email digest. Requires `pnpm dev` on :3000 and
 * Mailpit on :1025 (see docs/running-guide.md).
 *
 * Usage: pnpm digest:run [--date YYYY-MM-DD] [--force]
 */
const args = process.argv.slice(2);
const params = new URLSearchParams();

const dateIndex = args.indexOf("--date");
if (dateIndex !== -1) {
  const date = args[dateIndex + 1];
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    console.error("Invalid --date value. Use YYYY-MM-DD.");
    process.exit(1);
  }
  params.set("date", date);
}
if (args.includes("--force")) {
  params.set("force", "1");
}

const baseUrl = (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, "");
const query = params.toString();
const url = `${baseUrl}/api/cron/email-digest${query ? `?${query}` : ""}`;

try {
  const response = await fetch(url, { cache: "no-store" });
  const body = await response.json().catch(() => null);
  if (!response.ok) {
    console.error(`Digest failed (${response.status}):`, JSON.stringify(body, null, 2));
    process.exit(1);
  }
  console.log(JSON.stringify(body, null, 2));
} catch (error) {
  console.error(
    `Could not reach ${url}. Start "pnpm dev" first.`,
    error instanceof Error ? error.message : error,
  );
  process.exit(1);
}

#!/usr/bin/env node
/**
 * Local recurring trigger for the email digest. Fires the same localhost route
 * as `pnpm digest:run` once a day at 07:00 Asia/Ho_Chi_Minh by default.
 *
 * Usage: pnpm digest:schedule [--run-now] [--hour 7]
 * Requires `pnpm dev` (or `pnpm start`) and Mailpit on localhost:1025.
 */
import { pathToFileURL } from "node:url";

const ICT_TIMEZONE = "Asia/Ho_Chi_Minh";
const DEFAULT_HOUR = 7;

function getIctParts(now) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ICT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);

  const result = {};
  for (const part of parts) {
    if (part.type !== "literal") result[part.type] = Number(part.value);
  }
  return result;
}

/**
 * Milliseconds from `now` until the next `hour:00` in Asia/Ho_Chi_Minh.
 * @param {Date} [now]
 * @param {number} [hour]
 * @returns {number}
 */
export function msUntilNextIctHour(now = new Date(), hour = DEFAULT_HOUR) {
  const { year, month, day, hour: currentHour, minute, second } =
    getIctParts(now);
  const ictOffsetMs =
    Date.UTC(year, month - 1, day, currentHour, minute, second) -
    Math.floor(now.getTime() / 1000) * 1000;

  let target = Date.UTC(year, month - 1, day, hour, 0, 0) - ictOffsetMs;
  if (target <= now.getTime()) {
    target += 86_400_000;
  }
  return target - now.getTime();
}

async function triggerDigest(baseUrl) {
  const url = `${baseUrl}/api/cron/email-digest`;
  const response = await fetch(url, { cache: "no-store" });
  const body = await response.json().catch(() => null);
  console.log(`[${new Date().toISOString()}] ${response.status}`, JSON.stringify(body));
  if (!response.ok) {
    throw new Error(`Digest request failed (${response.status})`);
  }
  return body;
}

/**
 * @param {object} [options]
 * @param {number} [options.hour]
 * @param {boolean} [options.runNow]
 * @param {string} [options.baseUrl]
 * @param {(fn: () => void | Promise<void>, delay: number) => unknown} [options.schedule]
 * @param {(handle: unknown) => void} [options.cancel]
 * @param {{ log: (...args: unknown[]) => void, error: (...args: unknown[]) => void }} [options.logger]
 */
export function startDigestScheduler({
  hour = DEFAULT_HOUR,
  runNow = false,
  baseUrl = (process.env.APP_BASE_URL || "http://localhost:3000").replace(/\/$/, ""),
  schedule = (fn, delay) => setTimeout(fn, delay),
  cancel = (handle) => clearTimeout(handle),
  logger = console,
} = {}) {
  let timer = null;
  let stopped = false;

  const scheduleNext = () => {
    if (stopped) return;
    const delay = msUntilNextIctHour(new Date(), hour);
    const nextAt = new Date(Date.now() + delay);
    logger.log(`Next digest at ${nextAt.toISOString()} (${hour}:00 ICT)`);
    timer = schedule(async () => {
      try {
        await triggerDigest(baseUrl);
      } catch (error) {
        logger.error("Scheduled digest failed:", error instanceof Error ? error.message : error);
      }
      scheduleNext();
    }, delay);
  };

  const initial = runNow
    ? triggerDigest(baseUrl).then(() => scheduleNext())
    : Promise.resolve(scheduleNext());

  const stop = () => {
    stopped = true;
    if (timer !== null) cancel(timer);
    logger.log("Digest scheduler stopped.");
  };

  return { initial, stop };
}

function main() {
  const args = process.argv.slice(2);
  const runNow = args.includes("--run-now");
  let hour = DEFAULT_HOUR;

  const hourIndex = args.indexOf("--hour");
  const hourArg = hourIndex !== -1 ? args[hourIndex + 1] : args.find((a) => a.startsWith("--hour="))?.slice(7);
  if (hourArg !== undefined) {
    if (!/^\d{1,2}$/.test(hourArg) || Number(hourArg) > 23) {
      console.error("Invalid --hour value. Use 0-23 (ICT).");
      process.exit(1);
    }
    hour = Number(hourArg);
  }

  const { initial, stop } = startDigestScheduler({ hour, runNow });
  initial.catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    stop();
    process.exit(1);
  });

  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
      stop();
      process.exit(0);
    });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}

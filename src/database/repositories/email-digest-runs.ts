import { eq, sql } from "drizzle-orm";
import { db } from "../client";
import {
  emailDigestRuns,
  type EmailDigestRun,
} from "../schema";

export interface EmailDigestCounts {
  recipientCount: number;
  sentCount: number;
  loggedCount: number;
  failedCount: number;
}

/**
 * Atomically claims a digest date. Returns the created run, or null if that
 * date was already claimed (idempotency guard for duplicate invocations).
 */
export async function claimEmailDigestRun(
  digestDate: string,
): Promise<EmailDigestRun | null> {
  const rows = await db
    .insert(emailDigestRuns)
    .values({ digestDate, status: "running" })
    .onConflictDoNothing({ target: emailDigestRuns.digestDate })
    .returning();
  return rows[0] ?? null;
}

/** Reuses an existing run row for the given date (used by `--force`). */
export async function reclaimEmailDigestRun(
  digestDate: string,
): Promise<EmailDigestRun | null> {
  const rows = await db
    .update(emailDigestRuns)
    .set({
      status: "running",
      recipientCount: 0,
      sentCount: 0,
      loggedCount: 0,
      failedCount: 0,
      startedAt: sql`now()`,
      completedAt: null,
      errorMessage: null,
    })
    .where(eq(emailDigestRuns.digestDate, digestDate))
    .returning();
  return rows[0] ?? null;
}

export async function completeEmailDigestRun(
  id: string,
  counts: EmailDigestCounts,
): Promise<EmailDigestRun | null> {
  const rows = await db
    .update(emailDigestRuns)
    .set({
      status: "succeeded",
      recipientCount: counts.recipientCount,
      sentCount: counts.sentCount,
      loggedCount: counts.loggedCount,
      failedCount: counts.failedCount,
      completedAt: sql`now()`,
      errorMessage: null,
    })
    .where(eq(emailDigestRuns.id, id))
    .returning();
  return rows[0] ?? null;
}

export async function failEmailDigestRun(
  id: string,
  errorMessage: string,
): Promise<EmailDigestRun | null> {
  const rows = await db
    .update(emailDigestRuns)
    .set({
      status: "failed",
      completedAt: sql`now()`,
      errorMessage: errorMessage.slice(0, 1000),
    })
    .where(eq(emailDigestRuns.id, id))
    .returning();
  return rows[0] ?? null;
}

export async function findEmailDigestRunByDate(
  digestDate: string,
): Promise<EmailDigestRun | null> {
  const rows = await db
    .select()
    .from(emailDigestRuns)
    .where(eq(emailDigestRuns.digestDate, digestDate))
    .limit(1);
  return rows[0] ?? null;
}

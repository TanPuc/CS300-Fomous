import "server-only";

import { and, asc, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import {
  claimEmailDigestRun,
  clubs,
  completeEmailDigestRun,
  events,
  failEmailDigestRun,
  reclaimEmailDigestRun,
  userClubSubscriptions,
  users,
} from "@/database";
import { db } from "@/server/db";
import {
  buildEventDigestEmail,
  dispatchEmails,
  type DigestEventItem,
  type EmailDispatchMessage,
} from "./emailService";
import { summarizeLocation } from "./notificationService";

export const DIGEST_WINDOW_DAYS = 7;
const ICT_TIMEZONE = "Asia/Ho_Chi_Minh";

export interface DigestOptions {
  /** Reference time for the ICT date and lookahead window (defaults to now). */
  now?: Date;
  /** Re-run even if this ICT date was already claimed. */
  force?: boolean;
}

export interface DigestResult {
  digestDate: string;
  skipped: boolean;
  recipientCount: number;
  sentCount: number;
  loggedCount: number;
  failedCount: number;
}

export interface EligibleDigestEvent extends DigestEventItem {
  clubId: string;
}

export interface DigestSubscriber {
  userId: string;
  email: string;
  fullName: string | null;
  clubId: string;
}

export function getIctDate(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: ICT_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

export function getDigestWindow(reference: Date): { start: Date; end: Date } {
  const start = new Date(reference.getTime());
  const end = new Date(start.getTime() + DIGEST_WINDOW_DAYS * 86_400_000);
  return { start, end };
}

/** Pure grouping helper: one email per user with their deduplicated upcoming events. */
export function buildDigestMessages(
  subscriberRows: DigestSubscriber[],
  eventRows: EligibleDigestEvent[],
): EmailDispatchMessage[] {
  const eventsByClub = new Map<string, EligibleDigestEvent[]>();
  for (const event of eventRows) {
    const list = eventsByClub.get(event.clubId) ?? [];
    list.push(event);
    eventsByClub.set(event.clubId, list);
  }

  const byUser = new Map<
    string,
    {
      userId: string;
      email: string;
      fullName: string | null;
      events: Map<string, EligibleDigestEvent>;
    }
  >();
  for (const row of subscriberRows) {
    const clubEvents = eventsByClub.get(row.clubId);
    if (!clubEvents || clubEvents.length === 0) continue;
    const email = row.email.trim().toLowerCase();
    if (!email || !email.includes("@")) continue;
    let user = byUser.get(row.userId);
    if (!user) {
      user = {
        userId: row.userId,
        email,
        fullName: row.fullName,
        events: new Map(),
      };
      byUser.set(row.userId, user);
    }
    for (const event of clubEvents) {
      user.events.set(event.id, event);
    }
  }

  const messages: EmailDispatchMessage[] = [];
  for (const user of byUser.values()) {
    if (user.events.size === 0) continue;
    const userEvents = Array.from(user.events.values()).sort(
      (a, b) => (a.startAt?.getTime() ?? 0) - (b.startAt?.getTime() ?? 0),
    );
    const rendered = buildEventDigestEmail({
      recipientName: user.fullName,
      events: userEvents,
    });
    messages.push({
      recipientUserId: user.userId,
      recipientEmail: user.email,
      recipientName: user.fullName,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      templateType: "event_digest",
    });
  }
  return messages;
}

export async function runEmailDigest(
  options: DigestOptions = {},
): Promise<DigestResult> {
  const now = options.now ?? new Date();
  const digestDate = getIctDate(now);

  let run = await claimEmailDigestRun(digestDate);
  if (!run && options.force) {
    run = await reclaimEmailDigestRun(digestDate);
  }
  if (!run) {
    return {
      digestDate,
      skipped: true,
      recipientCount: 0,
      sentCount: 0,
      loggedCount: 0,
      failedCount: 0,
    };
  }

  try {
    const window = getDigestWindow(now);
    const eventRows = await db
      .select({
        id: events.id,
        clubId: events.clubId,
        title: events.title,
        slug: events.slug,
        startAt: events.startAt,
        locationName: events.locationName,
        locationAddress: events.locationAddress,
        meetingUrl: events.meetingUrl,
        clubName: clubs.name,
      })
      .from(events)
      .innerJoin(clubs, eq(events.clubId, clubs.id))
      .where(
        and(
          eq(events.publicationStatus, "published"),
          isNull(events.deletedAt),
          isNotNull(events.startAt),
          gte(events.startAt, window.start),
          lt(events.startAt, window.end),
          eq(clubs.status, "verified"),
          isNull(clubs.deletedAt),
        ),
      )
      .orderBy(asc(events.startAt));

    const eligibleEvents: EligibleDigestEvent[] = eventRows
      .filter((row) => row.clubId !== null)
      .map((row) => ({
        id: row.id,
        clubId: row.clubId as string,
        title: row.title,
        slug: row.slug,
        clubName: row.clubName,
        startAt: row.startAt,
        locationSummary: summarizeLocation({
          locationName: row.locationName,
          locationAddress: row.locationAddress,
          meetingUrl: row.meetingUrl,
        }),
      }));

    const clubIds = Array.from(new Set(eligibleEvents.map((event) => event.clubId)));
    const subscriberRows: DigestSubscriber[] =
      clubIds.length > 0
        ? await db
            .select({
              userId: users.id,
              email: users.email,
              fullName: users.fullName,
              clubId: userClubSubscriptions.clubId,
            })
            .from(userClubSubscriptions)
            .innerJoin(users, eq(userClubSubscriptions.userId, users.id))
            .where(
              and(
                inArray(userClubSubscriptions.clubId, clubIds),
                eq(userClubSubscriptions.notifyEmail, true),
                eq(users.isActive, true),
              ),
            )
        : [];

    const messages = buildDigestMessages(subscriberRows, eligibleEvents);
    const summary = await dispatchEmails(messages);
    await completeEmailDigestRun(run.id, summary);
    return { digestDate, skipped: false, ...summary };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await failEmailDigestRun(run.id, message);
    throw error;
  }
}

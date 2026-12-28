import "server-only";

import { and, asc, eq, gte, inArray, isNotNull, isNull, lt } from "drizzle-orm";
import {
  claimEmailDigestRun,
  clubs,
  completeEmailDigestRun,
  events,
  eventTags,
  failEmailDigestRun,
  reclaimEmailDigestRun,
  tags,
  userClubSubscriptions,
  userTagSubscriptions,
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

export type DigestFrequency = "daily" | "weekly" | "off";

export interface UserDigestPreferences {
  frequency: DigestFrequency;
  drlOnly: boolean;
}

export class DigestValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DigestValidationError";
  }
}

export interface EligibleDigestEvent extends DigestEventItem {
  clubId: string;
  hasDrl?: boolean;
  tagIds?: string[];
  tagNames?: string[];
}

export interface DigestSubscriber {
  userId: string;
  email: string;
  fullName: string | null;
  clubId: string;
  digestFrequency?: string | null;
  digestDrlOnly?: boolean | null;
}

const VALID_FREQUENCIES = new Set<DigestFrequency>(["daily", "weekly", "off"]);

function normalizeDigestFrequency(value: string | null | undefined): DigestFrequency {
  if (value === "weekly" || value === "off") return value;
  return "daily";
}

export function isWeeklyDigestDay(date: Date): boolean {
  const weekday = new Intl.DateTimeFormat("en-US", {
    timeZone: ICT_TIMEZONE,
    weekday: "short",
  }).format(date);
  return weekday === "Mon";
}

export function shouldReceiveDigest(
  frequency: string | null | undefined,
  now: Date,
): boolean {
  const normalized = normalizeDigestFrequency(frequency);
  if (normalized === "off") return false;
  if (normalized === "weekly") return isWeeklyDigestDay(now);
  return true;
}

export async function getUserDigestPreferences(
  userId: string,
): Promise<UserDigestPreferences> {
  const [row] = await db
    .select({
      digestFrequency: users.digestFrequency,
      digestDrlOnly: users.digestDrlOnly,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  return {
    frequency: normalizeDigestFrequency(row?.digestFrequency),
    drlOnly: Boolean(row?.digestDrlOnly),
  };
}

export async function updateUserDigestPreferences(
  userId: string,
  input: {
    frequency?: string;
    drlOnly?: boolean;
  },
): Promise<UserDigestPreferences> {
  const current = await getUserDigestPreferences(userId);
  const frequency =
    input.frequency !== undefined
      ? (input.frequency.trim().toLowerCase() as DigestFrequency)
      : current.frequency;
  if (!VALID_FREQUENCIES.has(frequency)) {
    throw new DigestValidationError("Choose daily, weekly, or off.");
  }

  const drlOnly =
    input.drlOnly !== undefined ? Boolean(input.drlOnly) : current.drlOnly;

  await db
    .update(users)
    .set({
      digestFrequency: frequency,
      digestDrlOnly: drlOnly,
    })
    .where(eq(users.id, userId));

  return { frequency, drlOnly };
}

async function loadUpcomingDigestEvents(reference: Date): Promise<EligibleDigestEvent[]> {
  const window = getDigestWindow(reference);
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
      drlPoints: events.drlPoints,
      drlCategory: events.drlCategory,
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

  const eventIds = eventRows.map((row) => row.id);
  const tagMap = new Map<string, { ids: string[]; names: string[]; hasDrl: boolean }>();
  if (eventIds.length > 0 && typeof eventTags !== "undefined" && typeof tags !== "undefined") {
    const tagRows = await db
      .select({
        eventId: eventTags.eventId,
        tagId: tags.id,
        tagName: tags.name,
        tagSlug: tags.slug,
      })
      .from(eventTags)
      .innerJoin(tags, eq(eventTags.tagId, tags.id))
      .where(and(inArray(eventTags.eventId, eventIds), eq(tags.isActive, true)));

    for (const row of tagRows) {
      const entry = tagMap.get(row.eventId) ?? { ids: [], names: [], hasDrl: false };
      entry.ids.push(row.tagId);
      entry.names.push(row.tagName);
      if (row.tagSlug === "drl") entry.hasDrl = true;
      tagMap.set(row.eventId, entry);
    }
  }

  return eventRows
    .filter((row) => row.clubId !== null)
    .map((row) => {
      const meta = tagMap.get(row.id);
      const hasDrl = Boolean(
        meta?.hasDrl ||
          row.drlCategory ||
          (typeof row.drlPoints === "number" && row.drlPoints > 0),
      );
      return {
        id: row.id,
        clubId: row.clubId as string,
        title: row.title,
        slug: row.slug,
        clubName: row.clubName,
        startAt: row.startAt,
        hasDrl,
        tagIds: meta?.ids ?? [],
        tagNames: meta?.names ?? [],
        locationSummary: summarizeLocation({
          locationName: row.locationName,
          locationAddress: row.locationAddress,
          meetingUrl: row.meetingUrl,
        }),
      };
    });
}

export async function buildUserDigestPreview(
  userId: string,
  now: Date = new Date(),
): Promise<{
  preferences: UserDigestPreferences;
  matchingEventCount: number;
  events: Array<{
    id: string;
    title: string;
    slug: string;
    clubName: string;
    startAt: string | null;
    locationSummary: string;
    hasDrl: boolean;
    tagNames: string[];
  }>;
  subject: string;
  text: string;
  html: string;
}> {
  const [preferences, clubSubs, tagSubs, allEvents, [userRow]] = await Promise.all([
    getUserDigestPreferences(userId),
    db
      .select({ clubId: userClubSubscriptions.clubId })
      .from(userClubSubscriptions)
      .where(
        and(
          eq(userClubSubscriptions.userId, userId),
          eq(userClubSubscriptions.notifyEmail, true),
        ),
      ),
    db
      .select({ tagId: userTagSubscriptions.tagId })
      .from(userTagSubscriptions)
      .where(
        and(
          eq(userTagSubscriptions.userId, userId),
          eq(userTagSubscriptions.notifyEmail, true),
        ),
      ),
    loadUpcomingDigestEvents(now),
    db
      .select({ fullName: users.fullName })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1),
  ]);

  const clubSet = new Set(clubSubs.map((s) => s.clubId));
  const tagSet = new Set(tagSubs.map((s) => s.tagId));

  const matched = allEvents.filter((event) => {
    const matchesClub = clubSet.has(event.clubId);
    const matchesTag = (event.tagIds ?? []).some((id) => tagSet.has(id));
    if (!matchesClub && !matchesTag) return false;
    if (preferences.drlOnly && !event.hasDrl) return false;
    return true;
  });

  const rendered = buildEventDigestEmail({
    recipientName: userRow?.fullName ?? null,
    events: matched,
  });

  return {
    preferences,
    matchingEventCount: matched.length,
    events: matched.map((event) => ({
      id: event.id,
      title: event.title,
      slug: event.slug,
      clubName: event.clubName,
      startAt: event.startAt ? event.startAt.toISOString() : null,
      locationSummary: event.locationSummary,
      hasDrl: Boolean(event.hasDrl),
      tagNames: event.tagNames ?? [],
    })),
    subject: rendered.subject,
    text: rendered.text,
    html: rendered.html,
  };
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
    const eligibleEvents = await loadUpcomingDigestEvents(now);
    const clubIds = Array.from(new Set(eligibleEvents.map((event) => event.clubId)));
    const allTagIds = Array.from(
      new Set(eligibleEvents.flatMap((event) => event.tagIds ?? [])),
    );

    const [subscriberRows, tagSubscriberRows] = await Promise.all([
      clubIds.length > 0
        ? db
            .select({
              userId: users.id,
              email: users.email,
              fullName: users.fullName,
              clubId: userClubSubscriptions.clubId,
              digestFrequency: users.digestFrequency,
              digestDrlOnly: users.digestDrlOnly,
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
        : Promise.resolve([] as DigestSubscriber[]),
      allTagIds.length > 0
        ? db
            .select({
              userId: users.id,
              email: users.email,
              fullName: users.fullName,
              tagId: userTagSubscriptions.tagId,
              digestFrequency: users.digestFrequency,
              digestDrlOnly: users.digestDrlOnly,
            })
            .from(userTagSubscriptions)
            .innerJoin(users, eq(userTagSubscriptions.userId, users.id))
            .where(
              and(
                inArray(userTagSubscriptions.tagId, allTagIds),
                eq(userTagSubscriptions.notifyEmail, true),
                eq(users.isActive, true),
              ),
            )
        : Promise.resolve([] as Array<{
            userId: string;
            email: string;
            fullName: string | null;
            tagId: string;
            digestFrequency?: string | null;
            digestDrlOnly?: boolean | null;
          }>),
    ]);

    const activeClubSubs = subscriberRows.filter((row) =>
      shouldReceiveDigest(row.digestFrequency, now),
    );
    const activeTagSubs = tagSubscriberRows.filter((row) =>
      shouldReceiveDigest(row.digestFrequency, now),
    );

    const byUser = new Map<
      string,
      {
        userId: string;
        email: string;
        fullName: string | null;
        drlOnly: boolean;
        events: Map<string, EligibleDigestEvent>;
      }
    >();

    const eventsByClub = new Map<string, EligibleDigestEvent[]>();
    const eventsByTag = new Map<string, EligibleDigestEvent[]>();
    for (const event of eligibleEvents) {
      const clubList = eventsByClub.get(event.clubId) ?? [];
      clubList.push(event);
      eventsByClub.set(event.clubId, clubList);
      for (const tagId of event.tagIds ?? []) {
        const tagList = eventsByTag.get(tagId) ?? [];
        tagList.push(event);
        eventsByTag.set(tagId, tagList);
      }
    }

    const addUserEvents = (
      row: {
        userId: string;
        email: string;
        fullName: string | null;
        digestDrlOnly?: boolean | null;
      },
      candidates: EligibleDigestEvent[],
    ) => {
      const email = row.email.trim().toLowerCase();
      if (!email || !email.includes("@")) return;
      const drlOnly = Boolean(row.digestDrlOnly);
      const filtered = drlOnly
        ? candidates.filter((event) => Boolean(event.hasDrl))
        : candidates;
      if (filtered.length === 0) return;

      let entry = byUser.get(row.userId);
      if (!entry) {
        entry = {
          userId: row.userId,
          email,
          fullName: row.fullName,
          drlOnly,
          events: new Map(),
        };
        byUser.set(row.userId, entry);
      }
      for (const event of filtered) {
        entry.events.set(event.id, event);
      }
    };

    for (const row of activeClubSubs) {
      addUserEvents(row, eventsByClub.get(row.clubId) ?? []);
    }
    for (const row of activeTagSubs) {
      addUserEvents(row, eventsByTag.get(row.tagId) ?? []);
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

    const summary = await dispatchEmails(messages);
    await completeEmailDigestRun(run.id, summary);
    return { digestDate, skipped: false, ...summary };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    await failEmailDigestRun(run.id, message);
    throw error;
  }
}

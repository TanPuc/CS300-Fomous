import {
  and,
  asc,
  count,
  eq,
  exists,
  gt,
  gte,
  ilike,
  inArray,
  isNotNull,
  isNull,
  lt,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "../client";
import { alias } from "drizzle-orm/pg-core";
import {
  clubs,
  eventTags,
  events,
  tags,
  type Event,
  type EventLifecycleStatus,
  type EventUpdate,
  type NewEvent,
} from "../schema";
import {
  buildPaginated,
  escapeLike,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateEventInput = NewEvent;
export type UpdateEventInput = EventUpdate;

export type EventLifecycleFilter =
  | "upcoming"
  | "happening_now"
  | "archived";

export interface EventListFilters {
  search?: string;
  clubId?: string;
  clubIds?: string[];
  clubSlug?: string;
  createdBy?: string;
  publicationStatus?: Event["publicationStatus"];
  publicationStatuses?: Event["publicationStatus"][];
  lifecycle?: EventLifecycleFilter;
  tagIds?: string[];
  tagSlugs?: string[];
  excludeId?: string;
  startsAfter?: Date;
  startsBefore?: Date;
  includeDeleted?: boolean;
  verifiedClubsOnly?: boolean;
}

export type EventSortKey = "startAt" | "endAt" | "createdAt" | "updatedAt" | "title";

export type EventListInput = PaginationInput &
  SortInput<EventSortKey> &
  EventListFilters;

const eventSortColumns = {
  startAt: events.startAt,
  endAt: events.endAt,
  createdAt: events.createdAt,
  updatedAt: events.updatedAt,
  title: events.title,
} as const;

/** Lifecycle is derived from the schedule; it is never stored. */
export function getEventLifecycleStatus(
  event: Pick<Event, "startAt" | "endAt">,
  now: Date = new Date(),
): EventLifecycleStatus {
  if (event.endAt !== null && now >= event.endAt) {
    return "archived";
  }
  if (event.startAt === null || now < event.startAt) {
    return "upcoming";
  }
  return "happening_now";
}

export async function createEvent(input: CreateEventInput): Promise<Event> {
  const [created] = await db.insert(events).values(input).returning();
  return created;
}

export async function findEventById(
  id: string,
  options: { includeDeleted?: boolean } = {},
): Promise<Event | null> {
  const conditions: SQL[] = [eq(events.id, id)];
  if (!options.includeDeleted) {
    conditions.push(isNull(events.deletedAt));
  }
  const [event] = await db
    .select()
    .from(events)
    .where(and(...conditions))
    .limit(1);
  return event ?? null;
}

export async function findEventBySlug(
  slug: string,
  options: { includeDeleted?: boolean } = {},
): Promise<Event | null> {
  const conditions: SQL[] = [eq(events.slug, slug)];
  if (!options.includeDeleted) {
    conditions.push(isNull(events.deletedAt));
  }
  const [event] = await db
    .select()
    .from(events)
    .where(and(...conditions))
    .limit(1);
  return event ?? null;
}

export async function listEvents(
  input: EventListInput = {},
): Promise<Paginated<Event>> {
  const { page, limit, offset } = normalizePagination(input);
  if (input.clubIds && input.clubIds.length === 0) {
    return buildPaginated([], 0, page, limit);
  }
  const conditions: SQL[] = [];
  const now = new Date();

  if (!input.includeDeleted) {
    conditions.push(isNull(events.deletedAt));
  }
  if (input.search) {
    const pattern = `%${escapeLike(input.search)}%`;
    conditions.push(
      or(
        ilike(events.title, pattern),
        ilike(events.slug, pattern),
        ilike(events.description, pattern),
        ilike(events.locationName, pattern),
        ilike(events.locationAddress, pattern),
        exists(
          db
            .select({ one: sql`1` })
            .from(clubs)
            .where(
              and(
                eq(clubs.id, events.clubId),
                isNull(clubs.deletedAt),
                ilike(clubs.name, pattern),
              ),
            ),
        ),
        exists(
          db
            .select({ one: sql`1` })
            .from(eventTags)
            .innerJoin(tags, eq(eventTags.tagId, tags.id))
            .where(
              and(
                eq(eventTags.eventId, events.id),
                ilike(tags.name, pattern),
              ),
            ),
        ),
      ) as SQL,
    );
  }
  if (input.clubId) {
    conditions.push(eq(events.clubId, input.clubId));
  }
  if (input.clubIds && input.clubIds.length > 0) {
    conditions.push(inArray(events.clubId, input.clubIds));
  }
  if (input.clubSlug) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(clubs)
          .where(
            and(
              eq(clubs.id, events.clubId),
              eq(clubs.slug, input.clubSlug),
              isNull(clubs.deletedAt),
            ),
          ),
      ),
    );
  }
  if (input.createdBy) {
    conditions.push(eq(events.createdBy, input.createdBy));
  }
  if (input.excludeId) {
    conditions.push(ne(events.id, input.excludeId));
  }
  if (input.publicationStatus) {
    conditions.push(eq(events.publicationStatus, input.publicationStatus));
  }
  if (input.publicationStatuses && input.publicationStatuses.length > 0) {
    conditions.push(inArray(events.publicationStatus, input.publicationStatuses));
  }
  if (input.lifecycle === "upcoming") {
    conditions.push(
      or(isNull(events.endAt), gt(events.endAt, now)) as SQL,
      or(isNull(events.startAt), gt(events.startAt, now)) as SQL,
    );
  } else if (input.lifecycle === "happening_now") {
    conditions.push(
      or(isNull(events.endAt), gt(events.endAt, now)) as SQL,
      isNotNull(events.startAt),
      lte(events.startAt, now),
    );
  } else if (input.lifecycle === "archived") {
    conditions.push(isNotNull(events.endAt), lte(events.endAt, now));
  }
  if (input.tagIds && input.tagIds.length > 0) {
    const uniqueTagIds = Array.from(new Set(input.tagIds));
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(eventTags)
          .where(
            and(
              eq(eventTags.eventId, events.id),
              inArray(eventTags.tagId, uniqueTagIds),
            ),
          )
          .groupBy(eventTags.eventId)
          .having(
            sql`count(distinct ${eventTags.tagId}) = ${uniqueTagIds.length}`,
          ),
      ),
    );
  }
  if (input.tagSlugs && input.tagSlugs.length > 0) {
    const uniqueTagSlugs = Array.from(new Set(input.tagSlugs));
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(eventTags)
          .innerJoin(tags, eq(eventTags.tagId, tags.id))
          .where(
            and(
              eq(eventTags.eventId, events.id),
              inArray(tags.slug, uniqueTagSlugs),
            ),
          )
          .groupBy(eventTags.eventId)
          .having(
            sql`count(distinct ${eventTags.tagId}) = ${uniqueTagSlugs.length}`,
          ),
      ),
    );
  }
  if (input.startsAfter) {
    conditions.push(
      isNotNull(events.startAt),
      gte(events.startAt, input.startsAfter),
    );
  }
  if (input.startsBefore) {
    conditions.push(
      isNotNull(events.startAt),
      lte(events.startAt, input.startsBefore),
    );
  }
  if (input.verifiedClubsOnly) {
    conditions.push(
      or(
        isNull(events.clubId),
        exists(
          db
            .select({ one: sql`1` })
            .from(clubs)
            .where(
              and(
                eq(clubs.id, events.clubId),
                eq(clubs.status, "verified"),
                isNull(clubs.deletedAt),
              ),
            ),
        ),
      ) as SQL,
    );
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    eventSortColumns[input.sortBy as EventSortKey] ?? eventSortColumns.startAt;
  const order =
    input.sortOrder === "desc"
      ? sql`${sortColumn} DESC NULLS LAST`
      : sql`${sortColumn} ASC NULLS LAST`;

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(events)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(events).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export interface OverlappingEventsInput {
  startAt: Date;
  endAt: Date;
  excludeEventId?: string;
  publicationStatus?: Event["publicationStatus"];
  verifiedClubsOnly?: boolean;
}

function overlappingEventConditions(input: OverlappingEventsInput) {
  const conditions: SQL[] = [
    isNull(events.deletedAt),
    lt(events.startAt, input.endAt),
    gt(events.endAt, input.startAt),
  ];

  if (input.excludeEventId) {
    conditions.push(ne(events.id, input.excludeEventId));
  }
  if (input.publicationStatus) {
    conditions.push(eq(events.publicationStatus, input.publicationStatus));
  }
  if (input.verifiedClubsOnly) {
    conditions.push(
      or(
        isNull(events.clubId),
        exists(
          db
            .select({ one: sql`1` })
            .from(clubs)
            .where(
              and(
                eq(clubs.id, events.clubId),
                eq(clubs.status, "verified"),
                isNull(clubs.deletedAt),
              ),
            ),
        ),
      ) as SQL,
    );
  }
  return and(...conditions);
}

export async function listOverlappingEvents(input: OverlappingEventsInput): Promise<Event[]> {
  return db
    .select()
    .from(events)
    .where(overlappingEventConditions(input))
    .orderBy(asc(events.startAt));
}

export async function listCalendarEvents(startAt: Date, endAt: Date) {
  const other = alias(events, "other_event");
  const conflict = db.select({ one: sql`1` }).from(other).where(and(
    ne(other.id, events.id), eq(other.publicationStatus, "published"), isNull(other.deletedAt),
    lt(other.startAt, events.endAt), gt(other.endAt, events.startAt),
    or(
      isNull(other.clubId),
      exists(
        db
          .select({ one: sql`1` })
          .from(clubs)
          .where(
            and(
              eq(clubs.id, other.clubId),
              eq(clubs.status, "verified"),
              isNull(clubs.deletedAt),
            ),
          ),
      ),
    ) as SQL,
  ));
  // Qualify both sides of the correlated subquery, including the outer
  // table's columns when Drizzle builds the inner SELECT.
  return db.select({ event: events, overlaps: exists(conflict).mapWith(Boolean) })
    .from(events).where(overlappingEventConditions({ startAt, endAt, publicationStatus: "published", verifiedClubsOnly: true }))
    .orderBy(asc(events.startAt), asc(events.id));
}

export async function updateEvent(
  id: string,
  input: UpdateEventInput,
): Promise<Event | null> {
  if (Object.keys(input).length === 0) {
    return findEventById(id);
  }
  const [updated] = await db
    .update(events)
    .set(input)
    .where(eq(events.id, id))
    .returning();
  return updated ?? null;
}

export async function updateEventWithVersion(
  id: string,
  expectedUpdatedAt: Date,
  input: UpdateEventInput,
): Promise<Event | null> {
  const [updated] = await db
    .update(events)
    .set(input)
    .where(
      and(
        eq(events.id, id),
        isNull(events.deletedAt),
        sql`date_trunc('milliseconds', ${events.updatedAt}) = date_trunc('milliseconds', ${expectedUpdatedAt.toISOString()}::timestamptz)`,
      ),
    )
    .returning();
  return updated ?? null;
}

export async function replaceEventTags(
  eventId: string,
  tagIds: string[],
): Promise<void> {
  const uniqueTagIds = Array.from(new Set(tagIds.filter(Boolean)));
  await db.transaction(async (tx) => {
    await tx.delete(eventTags).where(eq(eventTags.eventId, eventId));
    if (uniqueTagIds.length > 0) {
      await tx
        .insert(eventTags)
        .values(uniqueTagIds.map((tagId) => ({ eventId, tagId })));
    }
  });
}

export async function publishEvent(id: string): Promise<Event | null> {
  return updateEvent(id, { publicationStatus: "published" });
}

export async function cancelEvent(id: string): Promise<Event | null> {
  return updateEvent(id, { publicationStatus: "cancelled" });
}

export async function softDeleteEvent(id: string): Promise<Event | null> {
  const [deleted] = await db
    .update(events)
    .set({ deletedAt: new Date() })
    .where(and(eq(events.id, id), isNull(events.deletedAt)))
    .returning();
  return deleted ?? findEventById(id, { includeDeleted: true });
}

export async function hardDeleteEvent(id: string): Promise<Event | null> {
  const [deleted] = await db
    .delete(events)
    .where(eq(events.id, id))
    .returning();
  return deleted ?? null;
}

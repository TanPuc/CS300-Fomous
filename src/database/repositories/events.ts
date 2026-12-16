import {
  and,
  count,
  eq,
  exists,
  gt,
  gte,
  ilike,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "../client";
import {
  eventTags,
  events,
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
  createdBy?: string;
  publicationStatus?: Event["publicationStatus"];
  lifecycle?: EventLifecycleFilter;
  tagId?: string;
  startsAfter?: Date;
  startsBefore?: Date;
  includeDeleted?: boolean;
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
      ) as SQL,
    );
  }
  if (input.clubId) {
    conditions.push(eq(events.clubId, input.clubId));
  }
  if (input.createdBy) {
    conditions.push(eq(events.createdBy, input.createdBy));
  }
  if (input.publicationStatus) {
    conditions.push(eq(events.publicationStatus, input.publicationStatus));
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
  if (input.tagId) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(eventTags)
          .where(
            and(
              eq(eventTags.eventId, events.id),
              eq(eventTags.tagId, input.tagId),
            ),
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

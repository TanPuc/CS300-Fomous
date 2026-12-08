import { and, asc, count, desc, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  eventTags,
  type EventTag,
  type EventTagUpdate,
  type NewEventTag,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateEventTagInput = NewEventTag;
export type UpdateEventTagInput = EventTagUpdate;

export interface EventTagListFilters {
  eventId?: string;
  tagId?: string;
}

export interface MultiTagListFilters {
  tagIds?: string[]
}

export type EventTagSortKey = "taggedAt";

export type EventTagListInput = PaginationInput &
  SortInput<EventTagSortKey> &
  EventTagListFilters;

export type EventMultiTagListInput = PaginationInput &
  SortInput<EventTagSortKey> &
  MultiTagListFilters;

const sortColumns = {
  taggedAt: eventTags.taggedAt,
} as const;

export async function createEventTag(
  input: CreateEventTagInput,
): Promise<EventTag> {
  const [created] = await db.insert(eventTags).values(input).returning();
  return created;
}

export async function createEventTags(
  input: CreateEventTagInput[],
): Promise<EventTag[]> {
  if (input.length === 0) {
    return [];
  }
  return db.insert(eventTags).values(input).returning();
}

export async function findEventTag(
  eventId: string,
  tagId: string,
): Promise<EventTag | null> {
  const [row] = await db
    .select()
    .from(eventTags)
    .where(and(eq(eventTags.eventId, eventId), eq(eventTags.tagId, tagId)))
    .limit(1);
  return row ?? null;
}

export async function listEventTags(
  input: EventTagListInput = {},
): Promise<Paginated<EventTag>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.eventId) {
    conditions.push(eq(eventTags.eventId, input.eventId));
  }
  if (input.tagId) {
    conditions.push(eq(eventTags.tagId, input.tagId));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    sortColumns[input.sortBy as EventTagSortKey] ?? sortColumns.taggedAt;
  const order = input.sortOrder === "desc" ? desc(sortColumn) : asc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(eventTags)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(eventTags).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function listEventbyMultiTags(
  input: EventMultiTagListInput
): Promise<Paginated<EventTag>>
{
  const { page, limit, offset } = normalizePagination(input)
  
  const tags = input.tagIds

  const where = tags? inArray(eventTags.tagId, tags) : undefined
  const sortColumn =
    sortColumns[input.sortBy as EventTagSortKey] ?? sortColumns.taggedAt;
  const order = input.sortOrder === "desc" ? desc(sortColumn) : asc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db.
      select().
      from(eventTags).
      where(where).
      orderBy(order).
      limit(limit).
      offset(offset),
    db.select({ value: count() }).from(eventTags).where(where), 
  ])

  return buildPaginated(items, totalRow?.value ?? 0, page, limit)
}

export async function updateEventTag(
  eventId: string,
  tagId: string,
  input: UpdateEventTagInput,
): Promise<EventTag | null> {
  if (Object.keys(input).length === 0) {
    return findEventTag(eventId, tagId);
  }
  const [updated] = await db
    .update(eventTags)
    .set(input)
    .where(and(eq(eventTags.eventId, eventId), eq(eventTags.tagId, tagId)))
    .returning();
  return updated ?? null;
}

export async function hardDeleteEventTag(
  eventId: string,
  tagId: string,
): Promise<EventTag | null> {
  const [deleted] = await db
    .delete(eventTags)
    .where(and(eq(eventTags.eventId, eventId), eq(eventTags.tagId, tagId)))
    .returning();
  return deleted ?? null;
}

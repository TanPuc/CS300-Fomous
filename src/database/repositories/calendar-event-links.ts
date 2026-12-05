import { and, asc, count, desc, eq, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  calendarEventLinks,
  type CalendarEventLink,
  type CalendarEventLinkUpdate,
  type CalendarSyncStatus,
  type NewCalendarEventLink,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateCalendarEventLinkInput = NewCalendarEventLink;
export type UpdateCalendarEventLinkInput = CalendarEventLinkUpdate;

export interface CalendarEventLinkListFilters {
  connectionId?: string;
  eventId?: string;
  syncStatus?: CalendarSyncStatus;
}

export type CalendarEventLinkSortKey = "createdAt" | "updatedAt" | "lastSyncedAt";

export type CalendarEventLinkListInput = PaginationInput &
  SortInput<CalendarEventLinkSortKey> &
  CalendarEventLinkListFilters;

const sortColumns = {
  createdAt: calendarEventLinks.createdAt,
  updatedAt: calendarEventLinks.updatedAt,
  lastSyncedAt: calendarEventLinks.lastSyncedAt,
} as const;

export async function createCalendarEventLink(
  input: CreateCalendarEventLinkInput,
): Promise<CalendarEventLink> {
  const [created] = await db
    .insert(calendarEventLinks)
    .values(input)
    .returning();
  return created;
}

export async function findCalendarEventLinkById(
  id: string,
): Promise<CalendarEventLink | null> {
  const [link] = await db
    .select()
    .from(calendarEventLinks)
    .where(eq(calendarEventLinks.id, id))
    .limit(1);
  return link ?? null;
}

export async function findCalendarEventLink(
  connectionId: string,
  eventId: string,
): Promise<CalendarEventLink | null> {
  const [link] = await db
    .select()
    .from(calendarEventLinks)
    .where(
      and(
        eq(calendarEventLinks.connectionId, connectionId),
        eq(calendarEventLinks.eventId, eventId),
      ),
    )
    .limit(1);
  return link ?? null;
}

export async function listCalendarEventLinks(
  input: CalendarEventLinkListInput = {},
): Promise<Paginated<CalendarEventLink>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.connectionId) {
    conditions.push(eq(calendarEventLinks.connectionId, input.connectionId));
  }
  if (input.eventId) {
    conditions.push(eq(calendarEventLinks.eventId, input.eventId));
  }
  if (input.syncStatus) {
    conditions.push(eq(calendarEventLinks.syncStatus, input.syncStatus));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    sortColumns[input.sortBy as CalendarEventLinkSortKey] ??
    sortColumns.createdAt;
  const order = input.sortOrder === "asc" ? asc(sortColumn) : desc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(calendarEventLinks)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(calendarEventLinks).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function updateCalendarEventLink(
  id: string,
  input: UpdateCalendarEventLinkInput,
): Promise<CalendarEventLink | null> {
  if (Object.keys(input).length === 0) {
    return findCalendarEventLinkById(id);
  }
  const [updated] = await db
    .update(calendarEventLinks)
    .set(input)
    .where(eq(calendarEventLinks.id, id))
    .returning();
  return updated ?? null;
}

export async function hardDeleteCalendarEventLink(
  id: string,
): Promise<CalendarEventLink | null> {
  const [deleted] = await db
    .delete(calendarEventLinks)
    .where(eq(calendarEventLinks.id, id))
    .returning();
  return deleted ?? null;
}

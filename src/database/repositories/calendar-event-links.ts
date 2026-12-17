import { and, asc, count, desc, eq, inArray, isNull, ne, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  calendarConnections,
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

export async function countSyncedCalendarLinksByEventIds(
  eventIds: string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (eventIds.length === 0) return result;

  const rows = await db
    .select({
      eventId: calendarEventLinks.eventId,
      value: count(),
    })
    .from(calendarEventLinks)
    .where(
      and(
        inArray(calendarEventLinks.eventId, eventIds),
        eq(calendarEventLinks.syncStatus, "synced"),
      ),
    )
    .groupBy(calendarEventLinks.eventId);

  for (const row of rows) {
    result.set(row.eventId, Number(row.value));
  }
  return result;
}

export interface LinkedCalendarSyncTarget {
  linkId: string;
  connectionId: string;
  userId: string;
  providerEventId: string | null;
  providerCalendarId: string;
  accessToken: string;
  refreshToken: string | null;
  syncToken: string | null;
  tokenExpiresAt: Date;
}

export async function markCalendarLinksForEvent(
  eventId: string,
  syncStatus: "pending" | "removed",
): Promise<LinkedCalendarSyncTarget[]> {
  const condition =
    syncStatus === "pending"
      ? and(
          eq(calendarEventLinks.eventId, eventId),
          ne(calendarEventLinks.syncStatus, "removed"),
        )
      : eq(calendarEventLinks.eventId, eventId);

  const updated = await db
    .update(calendarEventLinks)
    .set({ syncStatus })
    .where(condition)
    .returning({
      linkId: calendarEventLinks.id,
      connectionId: calendarEventLinks.connectionId,
      providerEventId: calendarEventLinks.providerEventId,
      providerCalendarId: calendarEventLinks.providerCalendarId,
    });

  if (updated.length === 0) return [];

  const connectionIds = Array.from(
    new Set(updated.map((row) => row.connectionId)),
  );
  const connections = await db
    .select({
      id: calendarConnections.id,
      userId: calendarConnections.userId,
      accessToken: calendarConnections.accessToken,
      refreshToken: calendarConnections.refreshToken,
      syncToken: calendarConnections.syncToken,
      tokenExpiresAt: calendarConnections.tokenExpiresAt,
    })
    .from(calendarConnections)
    .where(
      and(
        inArray(calendarConnections.id, connectionIds),
        isNull(calendarConnections.revokedAt),
      ),
    );

  const connMap = new Map(connections.map((c) => [c.id, c]));
  const targets: LinkedCalendarSyncTarget[] = [];
  for (const row of updated) {
    const conn = connMap.get(row.connectionId);
    if (!conn) continue;
    targets.push({
      linkId: row.linkId,
      connectionId: row.connectionId,
      userId: conn.userId,
      providerEventId: row.providerEventId,
      providerCalendarId: row.providerCalendarId,
      accessToken: conn.accessToken,
      refreshToken: conn.refreshToken,
      syncToken: conn.syncToken,
      tokenExpiresAt: conn.tokenExpiresAt,
    });
  }
  return targets;
}

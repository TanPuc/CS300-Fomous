import { and, count, desc, eq, ilike, inArray, or, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  eventAuditLogs,
  type EventAuditAction,
  type EventAuditLog,
  type NewEventAuditLog,
  type UserRole,
} from "../schema";
import {
  buildPaginated,
  escapeLike,
  normalizePagination,
  type Paginated,
  type PaginationInput,
} from "./types";

export interface EventAuditLogListFilters {
  clubIds?: string[];
  eventId?: string;
  action?: EventAuditAction;
  actions?: EventAuditAction[];
  actorRole?: UserRole;
  search?: string;
}

export type EventAuditLogListInput = PaginationInput & EventAuditLogListFilters;

export async function createEventAuditLog(
  input: NewEventAuditLog,
): Promise<EventAuditLog> {
  const [created] = await db.insert(eventAuditLogs).values(input).returning();
  return created;
}

export async function listEventAuditLogs(
  input: EventAuditLogListInput = {},
): Promise<Paginated<EventAuditLog>> {
  const { page, limit, offset } = normalizePagination(input);
  if (input.clubIds && input.clubIds.length === 0) {
    return buildPaginated([], 0, page, limit);
  }

  const conditions: SQL[] = [];
  if (input.clubIds && input.clubIds.length > 0) {
    conditions.push(inArray(eventAuditLogs.clubId, input.clubIds));
  }
  if (input.eventId) {
    conditions.push(eq(eventAuditLogs.eventId, input.eventId));
  }
  if (input.action) {
    conditions.push(eq(eventAuditLogs.action, input.action));
  }
  if (input.actions && input.actions.length > 0) {
    conditions.push(inArray(eventAuditLogs.action, input.actions));
  }
  if (input.actorRole) {
    conditions.push(eq(eventAuditLogs.actorRole, input.actorRole));
  }
  const search = input.search?.trim();
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    conditions.push(
      or(
        ilike(eventAuditLogs.eventTitleSnapshot, pattern),
        ilike(eventAuditLogs.actorNameSnapshot, pattern),
        ilike(eventAuditLogs.actorEmailSnapshot, pattern),
        ilike(eventAuditLogs.reason, pattern),
      ) as SQL,
    );
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(eventAuditLogs)
      .where(where)
      .orderBy(desc(eventAuditLogs.createdAt), desc(eventAuditLogs.id))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(eventAuditLogs).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

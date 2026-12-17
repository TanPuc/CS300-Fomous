import {
  and,
  count,
  desc,
  eq,
  ilike,
  inArray,
  or,
  type SQL,
} from "drizzle-orm";
import { db } from "../client";
import {
  clubAuditLogs,
  type ClubAuditAction,
  type ClubAuditLog,
  type NewClubAuditLog,
} from "../schema";
import {
  buildPaginated,
  escapeLike,
  normalizePagination,
  type Paginated,
  type PaginationInput,
} from "./types";

export interface ClubAuditLogListFilters {
  clubId?: string;
  clubIds?: string[];
  actorId?: string;
  action?: ClubAuditAction;
  actions?: ClubAuditAction[];
  search?: string;
}

export type ClubAuditLogListInput = PaginationInput & ClubAuditLogListFilters;

export async function createClubAuditLog(
  input: NewClubAuditLog,
): Promise<ClubAuditLog> {
  const [created] = await db.insert(clubAuditLogs).values(input).returning();
  return created;
}

export async function listClubAuditLogs(
  input: ClubAuditLogListInput = {},
): Promise<Paginated<ClubAuditLog>> {
  const { page, limit, offset } = normalizePagination(input);
  if (input.clubIds && input.clubIds.length === 0) {
    return buildPaginated([], 0, page, limit);
  }

  const conditions: SQL[] = [];
  if (input.clubId) {
    conditions.push(eq(clubAuditLogs.clubId, input.clubId));
  }
  if (input.clubIds && input.clubIds.length > 0) {
    conditions.push(inArray(clubAuditLogs.clubId, input.clubIds));
  }
  if (input.actorId) {
    conditions.push(eq(clubAuditLogs.actorId, input.actorId));
  }
  if (input.action) {
    conditions.push(eq(clubAuditLogs.action, input.action));
  }
  if (input.actions && input.actions.length > 0) {
    conditions.push(inArray(clubAuditLogs.action, input.actions));
  }
  const search = input.search?.trim();
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    conditions.push(
      or(
        ilike(clubAuditLogs.clubNameSnapshot, pattern),
        ilike(clubAuditLogs.actorNameSnapshot, pattern),
        ilike(clubAuditLogs.actorEmailSnapshot, pattern),
        ilike(clubAuditLogs.targetNameSnapshot, pattern),
        ilike(clubAuditLogs.targetEmailSnapshot, pattern),
        ilike(clubAuditLogs.reason, pattern),
      ) as SQL,
    );
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(clubAuditLogs)
      .where(where)
      .orderBy(desc(clubAuditLogs.createdAt), desc(clubAuditLogs.id))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(clubAuditLogs).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

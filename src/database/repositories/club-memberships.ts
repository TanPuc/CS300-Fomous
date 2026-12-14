import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  type SQL,
} from "drizzle-orm";
import { db } from "../client";
import {
  clubMemberships,
  type ClubMembership,
  type ClubMembershipUpdate,
  type NewClubMembership,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateClubMembershipInput = NewClubMembership;
export type UpdateClubMembershipInput = ClubMembershipUpdate;

export interface ClubMembershipListFilters {
  clubId?: string;
  userId?: string;
  grantedBy?: string;
}

export type ClubMembershipSortKey = "grantedAt" | "createdAt";

export type ClubMembershipListInput = PaginationInput &
  SortInput<ClubMembershipSortKey> &
  ClubMembershipListFilters;

const sortColumns = {
  grantedAt: clubMemberships.grantedAt,
  createdAt: clubMemberships.createdAt,
} as const;

export async function createClubMembership(
  input: CreateClubMembershipInput,
): Promise<ClubMembership> {
  const [created] = await db
    .insert(clubMemberships)
    .values(input)
    .returning();
  return created;
}

export async function createClubMemberships(
  input: CreateClubMembershipInput[],
): Promise<ClubMembership[]> {
  if (input.length === 0) {
    return [];
  }
  return db.insert(clubMemberships).values(input).returning();
}

export async function findClubMembershipById(
  id: string,
): Promise<ClubMembership | null> {
  const [membership] = await db
    .select()
    .from(clubMemberships)
    .where(eq(clubMemberships.id, id))
    .limit(1);
  return membership ?? null;
}

export async function findClubMembership(
  clubId: string,
  userId: string,
): Promise<ClubMembership | null> {
  const [membership] = await db
    .select()
    .from(clubMemberships)
    .where(
      and(
        eq(clubMemberships.clubId, clubId),
        eq(clubMemberships.userId, userId),
      ),
    )
    .limit(1);
  return membership ?? null;
}

export async function listClubMemberships(
  input: ClubMembershipListInput = {},
): Promise<Paginated<ClubMembership>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.clubId) {
    conditions.push(eq(clubMemberships.clubId, input.clubId));
  }
  if (input.userId) {
    conditions.push(eq(clubMemberships.userId, input.userId));
  }
  if (input.grantedBy) {
    conditions.push(eq(clubMemberships.grantedBy, input.grantedBy));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    sortColumns[input.sortBy as ClubMembershipSortKey] ??
    sortColumns.grantedAt;
  const order = input.sortOrder === "asc" ? asc(sortColumn) : desc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(clubMemberships)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(clubMemberships).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function updateClubMembership(
  id: string,
  input: UpdateClubMembershipInput,
): Promise<ClubMembership | null> {
  if (Object.keys(input).length === 0) {
    return findClubMembershipById(id);
  }
  const [updated] = await db
    .update(clubMemberships)
    .set(input)
    .where(eq(clubMemberships.id, id))
    .returning();
  return updated ?? null;
}

export async function countMembersByClubIds(
  clubIds: string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (clubIds.length === 0) {
    return result;
  }

  const rows = await db
    .select({
      clubId: clubMemberships.clubId,
      value: count(),
    })
    .from(clubMemberships)
    .where(inArray(clubMemberships.clubId, clubIds))
    .groupBy(clubMemberships.clubId);

  for (const row of rows) {
    result.set(row.clubId, Number(row.value));
  }
  return result;
}

export async function hardDeleteClubMembership(
  id: string,
): Promise<ClubMembership | null> {
  const [deleted] = await db
    .delete(clubMemberships)
    .where(eq(clubMemberships.id, id))
    .returning();
  return deleted ?? null;
}

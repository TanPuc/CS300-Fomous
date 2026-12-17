import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  isNotNull,
  isNull,
  or,
  type SQL,
} from "drizzle-orm";
import { db } from "../client";
import {
  clubs,
  type Club,
  type ClubStatus,
  type ClubUpdate,
  type NewClub,
} from "../schema";
import {
  buildPaginated,
  escapeLike,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateClubInput = NewClub;
export type UpdateClubInput = ClubUpdate;

export interface ClubListFilters {
  search?: string;
  category?: string;
  status?: ClubStatus;
  createdBy?: string;
  verifiedBy?: string;
  hasFeedSource?: boolean;
  includeDeleted?: boolean;
}

export type ClubSortKey = "createdAt" | "updatedAt" | "name" | "slug";

export type ClubListInput = PaginationInput &
  SortInput<ClubSortKey> &
  ClubListFilters;

const clubSortColumns = {
  createdAt: clubs.createdAt,
  updatedAt: clubs.updatedAt,
  name: clubs.name,
  slug: clubs.slug,
} as const;

export async function createClub(input: CreateClubInput): Promise<Club> {
  const [created] = await db.insert(clubs).values(input).returning();
  return created;
}

export async function findClubById(
  id: string,
  options: { includeDeleted?: boolean } = {},
): Promise<Club | null> {
  const conditions: SQL[] = [eq(clubs.id, id)];
  if (!options.includeDeleted) {
    conditions.push(isNull(clubs.deletedAt));
  }
  const [club] = await db
    .select()
    .from(clubs)
    .where(and(...conditions))
    .limit(1);
  return club ?? null;
}

export async function findClubBySlug(
  slug: string,
  options: { includeDeleted?: boolean } = {},
): Promise<Club | null> {
  const conditions: SQL[] = [eq(clubs.slug, slug)];
  if (!options.includeDeleted) {
    conditions.push(isNull(clubs.deletedAt));
  }
  const [club] = await db
    .select()
    .from(clubs)
    .where(and(...conditions))
    .limit(1);
  return club ?? null;
}

export async function listClubs(
  input: ClubListInput = {},
): Promise<Paginated<Club>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (!input.includeDeleted) {
    conditions.push(isNull(clubs.deletedAt));
  }
  if (input.search) {
    const pattern = `%${escapeLike(input.search)}%`;
    conditions.push(
      or(
        ilike(clubs.name, pattern),
        ilike(clubs.slug, pattern),
        ilike(clubs.description, pattern),
      ) as SQL,
    );
  }
  if (input.category) {
    conditions.push(eq(clubs.category, input.category));
  }
  if (input.status) {
    conditions.push(eq(clubs.status, input.status));
  }
  if (input.createdBy) {
    conditions.push(eq(clubs.createdBy, input.createdBy));
  }
  if (input.verifiedBy) {
    conditions.push(eq(clubs.verifiedBy, input.verifiedBy));
  }
  if (input.hasFeedSource !== undefined) {
    conditions.push(
      input.hasFeedSource
        ? isNotNull(clubs.feedSource)
        : isNull(clubs.feedSource),
    );
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    clubSortColumns[input.sortBy as ClubSortKey] ?? clubSortColumns.createdAt;
  const order = input.sortOrder === "asc" ? asc(sortColumn) : desc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(clubs)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(clubs).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function updateClub(
  id: string,
  input: UpdateClubInput,
): Promise<Club | null> {
  if (Object.keys(input).length === 0) {
    return findClubById(id, { includeDeleted: true });
  }
  const [updated] = await db
    .update(clubs)
    .set(input)
    .where(eq(clubs.id, id))
    .returning();
  return updated ?? null;
}

export async function verifyClub(
  id: string,
  verifiedBy: string,
): Promise<Club | null> {
  return updateClub(id, {
    status: "verified",
    verifiedBy,
    verifiedAt: new Date(),
    statusReason: null,
    suspendedBy: null,
    suspendedAt: null,
  });
}

export async function suspendClub(
  id: string,
  suspendedBy?: string | null,
  reason?: string | null,
): Promise<Club | null> {
  return updateClub(id, {
    status: "suspended",
    suspendedBy: suspendedBy ?? null,
    suspendedAt: new Date(),
    statusReason: reason?.trim() || null,
  });
}

export async function countClubsByStatus(): Promise<{
  total: number;
  pending: number;
  verified: number;
  suspended: number;
}> {
  const rows = await db
    .select({
      status: clubs.status,
      value: count(),
    })
    .from(clubs)
    .where(isNull(clubs.deletedAt))
    .groupBy(clubs.status);

  const counts = { total: 0, pending: 0, verified: 0, suspended: 0 };
  for (const row of rows) {
    const val = Number(row.value);
    counts[row.status] = val;
    counts.total += val;
  }
  return counts;
}

export async function softDeleteClub(id: string): Promise<Club | null> {
  const [deleted] = await db
    .update(clubs)
    .set({ deletedAt: new Date(), feedSource: null })
    .where(and(eq(clubs.id, id), isNull(clubs.deletedAt)))
    .returning();
  return deleted ?? findClubById(id, { includeDeleted: true });
}

export async function listClubCategories(): Promise<string[]> {
  const rows = await db
    .selectDistinct({ category: clubs.category })
    .from(clubs)
    .where(
      and(
        eq(clubs.status, "verified"),
        isNull(clubs.deletedAt),
        isNotNull(clubs.category),
      ),
    )
    .orderBy(asc(clubs.category));

  return rows
    .map((row) => row.category)
    .filter((category): category is string => Boolean(category));
}

export async function hardDeleteClub(id: string): Promise<Club | null> {
  const [deleted] = await db
    .delete(clubs)
    .where(eq(clubs.id, id))
    .returning();
  return deleted ?? null;
}

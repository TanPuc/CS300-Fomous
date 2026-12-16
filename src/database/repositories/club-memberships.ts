import {
  and,
  asc,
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
  clubMemberships,
  users,
  type ClubMembership,
  type ClubMembershipRole,
  type ClubMembershipUpdate,
  type NewClubMembership,
  type UserRole,
} from "../schema";
import {
  buildPaginated,
  escapeLike,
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
  clubRole?: ClubMembershipRole;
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
  clubRole?: ClubMembershipRole,
): Promise<ClubMembership | null> {
  const conditions: SQL[] = [
    eq(clubMemberships.clubId, clubId),
    eq(clubMemberships.userId, userId),
  ];
  if (clubRole) {
    conditions.push(eq(clubMemberships.clubRole, clubRole));
  }
  const [membership] = await db
    .select()
    .from(clubMemberships)
    .where(and(...conditions))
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
  if (input.clubRole) {
    conditions.push(eq(clubMemberships.clubRole, input.clubRole));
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
  clubRole?: ClubMembershipRole,
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (clubIds.length === 0) {
    return result;
  }

  const conditions: SQL[] = [inArray(clubMemberships.clubId, clubIds)];
  if (clubRole) {
    conditions.push(eq(clubMemberships.clubRole, clubRole));
  }

  const rows = await db
    .select({
      clubId: clubMemberships.clubId,
      value: count(),
    })
    .from(clubMemberships)
    .where(and(...conditions))
    .groupBy(clubMemberships.clubId);

  for (const row of rows) {
    result.set(row.clubId, Number(row.value));
  }
  return result;
}

export async function countOrganizersByClubIds(
  clubIds: string[],
): Promise<Map<string, number>> {
  return countMembersByClubIds(clubIds, "organizer");
}

export interface ClubMemberWithUserRow {
  membershipId: string;
  clubId: string;
  userId: string;
  clubRole: ClubMembershipRole;
  memberTitle: string | null;
  notes: string | null;
  grantedBy: string | null;
  grantedAt: Date;
  fullName: string;
  email: string;
  studentId: string | null;
  faculty: string | null;
  platformRole: UserRole;
  isActive: boolean;
}

export async function listClubMembersWithUsers(
  input: PaginationInput & {
    clubId: string;
    clubRole?: ClubMembershipRole;
    search?: string;
  },
): Promise<Paginated<ClubMemberWithUserRow>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [eq(clubMemberships.clubId, input.clubId)];

  if (input.clubRole) {
    conditions.push(eq(clubMemberships.clubRole, input.clubRole));
  }

  const search = input.search?.trim();
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    conditions.push(
      or(
        ilike(users.fullName, pattern),
        ilike(users.email, pattern),
        ilike(users.studentId, pattern),
        ilike(clubMemberships.memberTitle, pattern),
      ) as SQL,
    );
  }

  const where = and(...conditions);

  const [items, [totalRow]] = await Promise.all([
    db
      .select({
        membershipId: clubMemberships.id,
        clubId: clubMemberships.clubId,
        userId: clubMemberships.userId,
        clubRole: clubMemberships.clubRole,
        memberTitle: clubMemberships.memberTitle,
        notes: clubMemberships.notes,
        grantedBy: clubMemberships.grantedBy,
        grantedAt: clubMemberships.grantedAt,
        fullName: users.fullName,
        email: users.email,
        studentId: users.studentId,
        faculty: users.faculty,
        platformRole: users.role,
        isActive: users.isActive,
      })
      .from(clubMemberships)
      .innerJoin(users, eq(clubMemberships.userId, users.id))
      .where(where)
      .orderBy(desc(clubMemberships.clubRole), asc(users.fullName))
      .limit(limit)
      .offset(offset),
    db
      .select({ value: count() })
      .from(clubMemberships)
      .innerJoin(users, eq(clubMemberships.userId, users.id))
      .where(where),
  ]);

  return buildPaginated(items, Number(totalRow?.value ?? 0), page, limit);
}

export async function listClubOrganizersWithUsers(
  clubIds: string[],
): Promise<ClubMemberWithUserRow[]> {
  if (clubIds.length === 0) return [];
  return db
    .select({
      membershipId: clubMemberships.id,
      clubId: clubMemberships.clubId,
      userId: clubMemberships.userId,
      clubRole: clubMemberships.clubRole,
      memberTitle: clubMemberships.memberTitle,
      notes: clubMemberships.notes,
      grantedBy: clubMemberships.grantedBy,
      grantedAt: clubMemberships.grantedAt,
      fullName: users.fullName,
      email: users.email,
      studentId: users.studentId,
      faculty: users.faculty,
      platformRole: users.role,
      isActive: users.isActive,
    })
    .from(clubMemberships)
    .innerJoin(users, eq(clubMemberships.userId, users.id))
    .where(
      and(
        inArray(clubMemberships.clubId, clubIds),
        eq(clubMemberships.clubRole, "organizer"),
      ),
    )
    .orderBy(asc(users.fullName));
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

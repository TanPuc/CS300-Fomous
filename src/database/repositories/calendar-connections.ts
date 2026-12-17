import {
  and,
  asc,
  count,
  desc,
  eq,
  isNull,
  type SQL,
} from "drizzle-orm";
import { db } from "../client";
import {
  calendarConnections,
  type CalendarConnectionCredentials,
  type CalendarConnectionUpdate,
  type CalendarProvider,
  type NewCalendarConnection,
  type PublicCalendarConnection,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateCalendarConnectionInput = NewCalendarConnection;
export type UpdateCalendarConnectionInput = CalendarConnectionUpdate;

/** Secrets are explicitly excluded from every normal read. */
const publicConnectionColumns = {
  id: calendarConnections.id,
  userId: calendarConnections.userId,
  provider: calendarConnections.provider,
  providerAccountId: calendarConnections.providerAccountId,
  accountEmail: calendarConnections.accountEmail,
  tokenExpiresAt: calendarConnections.tokenExpiresAt,
  scope: calendarConnections.scope,
  connectedAt: calendarConnections.connectedAt,
  lastSyncedAt: calendarConnections.lastSyncedAt,
  revokedAt: calendarConnections.revokedAt,
  createdAt: calendarConnections.createdAt,
  updatedAt: calendarConnections.updatedAt,
} as const;

export interface CalendarConnectionListFilters {
  userId?: string;
  provider?: CalendarProvider;
  includeRevoked?: boolean;
}

export type CalendarConnectionSortKey = "connectedAt" | "createdAt" | "updatedAt";

export type CalendarConnectionListInput = PaginationInput &
  SortInput<CalendarConnectionSortKey> &
  CalendarConnectionListFilters;

const sortColumns = {
  connectedAt: calendarConnections.connectedAt,
  createdAt: calendarConnections.createdAt,
  updatedAt: calendarConnections.updatedAt,
} as const;

export async function createCalendarConnection(
  input: CreateCalendarConnectionInput,
): Promise<PublicCalendarConnection> {
  const [created] = await db
    .insert(calendarConnections)
    .values(input)
    .returning(publicConnectionColumns);
  return created;
}

export async function findCalendarConnectionById(
  id: string,
  options: { includeRevoked?: boolean } = {},
): Promise<PublicCalendarConnection | null> {
  const conditions: SQL[] = [eq(calendarConnections.id, id)];
  if (!options.includeRevoked) {
    conditions.push(isNull(calendarConnections.revokedAt));
  }
  const [connection] = await db
    .select(publicConnectionColumns)
    .from(calendarConnections)
    .where(and(...conditions))
    .limit(1);
  return connection ?? null;
}

/** Server-only credential lookup. Never log or return the token fields. */
export async function findCalendarConnectionCredentials(
  id: string,
  options: { includeRevoked?: boolean } = {},
): Promise<CalendarConnectionCredentials | null> {
  const conditions: SQL[] = [eq(calendarConnections.id, id)];
  if (!options.includeRevoked) {
    conditions.push(isNull(calendarConnections.revokedAt));
  }
  const [connection] = await db
    .select({
      id: calendarConnections.id,
      userId: calendarConnections.userId,
      accessToken: calendarConnections.accessToken,
      refreshToken: calendarConnections.refreshToken,
      syncToken: calendarConnections.syncToken,
      tokenExpiresAt: calendarConnections.tokenExpiresAt,
    })
    .from(calendarConnections)
    .where(and(...conditions))
    .limit(1);
  return connection ?? null;
}

export async function listCalendarConnections(
  input: CalendarConnectionListInput = {},
): Promise<Paginated<PublicCalendarConnection>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (!input.includeRevoked) {
    conditions.push(isNull(calendarConnections.revokedAt));
  }
  if (input.userId) {
    conditions.push(eq(calendarConnections.userId, input.userId));
  }
  if (input.provider) {
    conditions.push(eq(calendarConnections.provider, input.provider));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    sortColumns[input.sortBy as CalendarConnectionSortKey] ??
    sortColumns.connectedAt;
  const order = input.sortOrder === "asc" ? asc(sortColumn) : desc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select(publicConnectionColumns)
      .from(calendarConnections)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(calendarConnections).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function updateCalendarConnection(
  id: string,
  input: UpdateCalendarConnectionInput,
): Promise<PublicCalendarConnection | null> {
  if (Object.keys(input).length === 0) {
    return findCalendarConnectionById(id, { includeRevoked: true });
  }
  const [updated] = await db
    .update(calendarConnections)
    .set(input)
    .where(eq(calendarConnections.id, id))
    .returning(publicConnectionColumns);
  return updated ?? null;
}

export async function revokeCalendarConnection(
  id: string,
): Promise<PublicCalendarConnection | null> {
  return updateCalendarConnection(id, { revokedAt: new Date() });
}

export async function hardDeleteCalendarConnection(
  id: string,
): Promise<PublicCalendarConnection | null> {
  const [deleted] = await db
    .delete(calendarConnections)
    .where(eq(calendarConnections.id, id))
    .returning(publicConnectionColumns);
  return deleted ?? null;
}

export async function findCalendarConnectionByUserAndProvider(
  userId: string,
  provider: CalendarProvider,
  options: { includeRevoked?: boolean } = {},
): Promise<PublicCalendarConnection | null> {
  const conditions: SQL[] = [
    eq(calendarConnections.userId, userId),
    eq(calendarConnections.provider, provider),
  ];
  if (!options.includeRevoked) {
    conditions.push(isNull(calendarConnections.revokedAt));
  }
  const [connection] = await db
    .select(publicConnectionColumns)
    .from(calendarConnections)
    .where(and(...conditions))
    .limit(1);
  return connection ?? null;
}

export async function findCalendarConnectionCredentialsByUserAndProvider(
  userId: string,
  provider: CalendarProvider,
  options: { includeRevoked?: boolean } = {},
): Promise<CalendarConnectionCredentials | null> {
  const conditions: SQL[] = [
    eq(calendarConnections.userId, userId),
    eq(calendarConnections.provider, provider),
  ];
  if (!options.includeRevoked) {
    conditions.push(isNull(calendarConnections.revokedAt));
  }
  const [connection] = await db
    .select({
      id: calendarConnections.id,
      userId: calendarConnections.userId,
      accessToken: calendarConnections.accessToken,
      refreshToken: calendarConnections.refreshToken,
      syncToken: calendarConnections.syncToken,
      tokenExpiresAt: calendarConnections.tokenExpiresAt,
    })
    .from(calendarConnections)
    .where(and(...conditions))
    .limit(1);
  return connection ?? null;
}

export async function upsertCalendarConnection(
  input: CreateCalendarConnectionInput,
): Promise<PublicCalendarConnection> {
  const provider = input.provider ?? "google";
  const [existing] = await db
    .select({ id: calendarConnections.id })
    .from(calendarConnections)
    .where(
      and(
        eq(calendarConnections.userId, input.userId),
        eq(calendarConnections.provider, provider),
      ),
    )
    .limit(1);

  if (existing) {
    const [updated] = await db
      .update(calendarConnections)
      .set({
        ...input,
        revokedAt: null,
      })
      .where(eq(calendarConnections.id, existing.id))
      .returning(publicConnectionColumns);
    return updated;
  }

  return createCalendarConnection(input);
}

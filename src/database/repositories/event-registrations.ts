import { and, asc, count, desc, eq, ilike, inArray, isNull, or, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  calendarConnections,
  calendarEventLinks,
  eventRegistrations,
  users,
  type CalendarSyncStatus,
  type EventRegistration,
} from "../schema";
import { buildPaginated, escapeLike, normalizePagination, type Paginated } from "./types";

export async function findEventRegistration(
  userId: string,
  eventId: string,
): Promise<EventRegistration | null> {
  const [row] = await db
    .select()
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.userId, userId),
        eq(eventRegistrations.eventId, eventId),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function upsertEventRegistration(
  userId: string,
  eventId: string,
): Promise<EventRegistration> {
  const existing = await findEventRegistration(userId, eventId);
  if (existing) {
    if (existing.cancelledAt) {
      const [updated] = await db
        .update(eventRegistrations)
        .set({ cancelledAt: null, registeredAt: new Date() })
        .where(eq(eventRegistrations.id, existing.id))
        .returning();
      return updated;
    }
    return existing;
  }

  const [created] = await db
    .insert(eventRegistrations)
    .values({ userId, eventId })
    .returning();
  return created;
}

export async function cancelEventRegistration(
  userId: string,
  eventId: string,
): Promise<EventRegistration | null> {
  const [updated] = await db
    .update(eventRegistrations)
    .set({ cancelledAt: new Date() })
    .where(
      and(
        eq(eventRegistrations.userId, userId),
        eq(eventRegistrations.eventId, eventId),
        isNull(eventRegistrations.cancelledAt),
      ),
    )
    .returning();
  return updated ?? null;
}

export async function listActiveRegisteredEventIds(
  userId: string,
): Promise<string[]> {
  const rows = await db
    .select({ eventId: eventRegistrations.eventId })
    .from(eventRegistrations)
    .where(
      and(
        eq(eventRegistrations.userId, userId),
        isNull(eventRegistrations.cancelledAt),
      ),
    );
  return rows.map((row) => row.eventId);
}

export async function countActiveRegistrationsByEventIds(
  eventIds: string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (eventIds.length === 0) return result;

  const rows = await db
    .select({
      eventId: eventRegistrations.eventId,
      value: count(),
    })
    .from(eventRegistrations)
    .where(
      and(
        inArray(eventRegistrations.eventId, eventIds),
        isNull(eventRegistrations.cancelledAt),
      ),
    )
    .groupBy(eventRegistrations.eventId);

  for (const row of rows) {
    result.set(row.eventId, Number(row.value));
  }
  return result;
}

export interface EventRegistrantRecord {
  registrationId: string;
  userId: string;
  fullName: string;
  email: string;
  studentId: string | null;
  faculty: string | null;
  registeredAt: Date;
  calendarSyncStatus: CalendarSyncStatus | null;
}

export async function listEventRegistrants(
  eventId: string,
  input: { search?: string; page?: number; limit?: number } = {},
): Promise<Paginated<EventRegistrantRecord>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [
    eq(eventRegistrations.eventId, eventId),
    isNull(eventRegistrations.cancelledAt),
  ];

  const search = input.search?.trim();
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    conditions.push(
      or(
        ilike(users.fullName, pattern),
        ilike(users.email, pattern),
        ilike(users.studentId, pattern),
      ) as SQL,
    );
  }

  const where = and(...conditions);

  const [items, [totalRow]] = await Promise.all([
    db
      .select({
        registrationId: eventRegistrations.id,
        userId: users.id,
        fullName: users.fullName,
        email: users.email,
        studentId: users.studentId,
        faculty: users.faculty,
        registeredAt: eventRegistrations.registeredAt,
        calendarSyncStatus: calendarEventLinks.syncStatus,
      })
      .from(eventRegistrations)
      .innerJoin(users, eq(eventRegistrations.userId, users.id))
      .leftJoin(
        calendarConnections,
        and(
          eq(calendarConnections.userId, users.id),
          eq(calendarConnections.provider, "google"),
          isNull(calendarConnections.revokedAt),
        ),
      )
      .leftJoin(
        calendarEventLinks,
        and(
          eq(calendarEventLinks.connectionId, calendarConnections.id),
          eq(calendarEventLinks.eventId, eventId),
        ),
      )
      .where(where)
      .orderBy(desc(eventRegistrations.registeredAt), asc(users.fullName))
      .limit(limit)
      .offset(offset),
    db
      .select({ value: count() })
      .from(eventRegistrations)
      .innerJoin(users, eq(eventRegistrations.userId, users.id))
      .where(where),
  ]);

  return buildPaginated(items, Number(totalRow?.value ?? 0), page, limit);
}

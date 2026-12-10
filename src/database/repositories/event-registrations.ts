import { and, eq, isNull } from "drizzle-orm";
import { db } from "../client";
import {
  eventRegistrations,
  type EventRegistration,
} from "../schema";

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

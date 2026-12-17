import { and, desc, eq, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  emailDeliveries,
  type EmailDelivery,
  type NewEmailDelivery,
} from "../schema";

export async function createEmailDeliveries(
  input: NewEmailDelivery[],
): Promise<EmailDelivery[]> {
  if (input.length === 0) return [];
  return db.insert(emailDeliveries).values(input).returning();
}

export async function listEmailDeliveries(options: {
  eventId?: string;
  clubId?: string;
  limit?: number;
} = {}): Promise<EmailDelivery[]> {
  const limit = Math.min(Math.max(options.limit ?? 50, 1), 200);
  const conditions: SQL[] = [];
  if (options.eventId) {
    conditions.push(eq(emailDeliveries.eventId, options.eventId));
  }
  if (options.clubId) {
    conditions.push(eq(emailDeliveries.clubId, options.clubId));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  return db
    .select()
    .from(emailDeliveries)
    .where(where)
    .orderBy(desc(emailDeliveries.createdAt), desc(emailDeliveries.id))
    .limit(limit);
}

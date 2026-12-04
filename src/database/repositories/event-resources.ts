import { and, asc, count, desc, eq, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  eventResources,
  type EventResource,
  type EventResourceType,
  type EventResourceUpdate,
  type NewEventResource,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateEventResourceInput = NewEventResource;
export type UpdateEventResourceInput = EventResourceUpdate;

export interface EventResourceListFilters {
  eventId?: string;
  resourceType?: EventResourceType;
  addedBy?: string;
}

export type EventResourceSortKey = "sortOrder" | "createdAt" | "updatedAt";

export type EventResourceListInput = PaginationInput &
  SortInput<EventResourceSortKey> &
  EventResourceListFilters;

const sortColumns = {
  sortOrder: eventResources.sortOrder,
  createdAt: eventResources.createdAt,
  updatedAt: eventResources.updatedAt,
} as const;

export async function createEventResource(
  input: CreateEventResourceInput,
): Promise<EventResource> {
  const [created] = await db.insert(eventResources).values(input).returning();
  return created;
}

export async function createEventResources(
  input: CreateEventResourceInput[],
): Promise<EventResource[]> {
  if (input.length === 0) {
    return [];
  }
  return db.insert(eventResources).values(input).returning();
}

export async function findEventResourceById(
  id: string,
): Promise<EventResource | null> {
  const [resource] = await db
    .select()
    .from(eventResources)
    .where(eq(eventResources.id, id))
    .limit(1);
  return resource ?? null;
}

export async function listEventResources(
  input: EventResourceListInput = {},
): Promise<Paginated<EventResource>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.eventId) {
    conditions.push(eq(eventResources.eventId, input.eventId));
  }
  if (input.resourceType) {
    conditions.push(eq(eventResources.resourceType, input.resourceType));
  }
  if (input.addedBy) {
    conditions.push(eq(eventResources.addedBy, input.addedBy));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    sortColumns[input.sortBy as EventResourceSortKey] ??
    sortColumns.sortOrder;
  const order = input.sortOrder === "desc" ? desc(sortColumn) : asc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(eventResources)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(eventResources).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function updateEventResource(
  id: string,
  input: UpdateEventResourceInput,
): Promise<EventResource | null> {
  if (Object.keys(input).length === 0) {
    return findEventResourceById(id);
  }
  const [updated] = await db
    .update(eventResources)
    .set(input)
    .where(eq(eventResources.id, id))
    .returning();
  return updated ?? null;
}

export async function hardDeleteEventResource(
  id: string,
): Promise<EventResource | null> {
  const [deleted] = await db
    .delete(eventResources)
    .where(eq(eventResources.id, id))
    .returning();
  return deleted ?? null;
}

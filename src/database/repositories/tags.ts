import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  ilike,
  inArray,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "../client";
import { eventTags, tags, type NewTag, type Tag, type TagUpdate } from "../schema";
import {
  buildPaginated,
  escapeLike,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateTagInput = NewTag;
export type UpdateTagInput = TagUpdate;

export interface TagListFilters {
  eventId?: string;
  search?: string;
  isActive?: boolean;
  createdBy?: string;
}

export type TagSortKey = "createdAt" | "updatedAt" | "name" | "slug";

export type TagListInput = PaginationInput &
  SortInput<TagSortKey> &
  TagListFilters;

const tagSortColumns = {
  createdAt: tags.createdAt,
  updatedAt: tags.updatedAt,
  name: tags.name,
  slug: tags.slug,
} as const;

export async function createTag(input: CreateTagInput): Promise<Tag> {
  const [created] = await db.insert(tags).values(input).returning();
  return created;
}

export async function findTagById(id: string): Promise<Tag | null> {
  const [tag] = await db.select().from(tags).where(eq(tags.id, id)).limit(1);
  return tag ?? null;
}

export async function findTagBySlug(slug: string): Promise<Tag | null> {
  const [tag] = await db
    .select()
    .from(tags)
    .where(eq(tags.slug, slug))
    .limit(1);
  return tag ?? null;
}

export async function listTags(
  input: TagListInput = {},
): Promise<Paginated<Tag>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.eventId) {
    conditions.push(
      exists(
        db
          .select({ one: sql`1` })
          .from(eventTags)
          .where(
            and(
              eq(eventTags.eventId, input.eventId),
              eq(eventTags.tagId, tags.id),
            ),
          ),
      ),
    );
  }
  if (input.search) {
    const pattern = `%${escapeLike(input.search)}%`;
    conditions.push(
      or(
        ilike(tags.name, pattern),
        ilike(tags.slug, pattern),
        ilike(tags.description, pattern),
      ) as SQL,
    );
  }
  if (input.isActive !== undefined) {
    conditions.push(eq(tags.isActive, input.isActive));
  }
  if (input.createdBy) {
    conditions.push(eq(tags.createdBy, input.createdBy));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    tagSortColumns[input.sortBy as TagSortKey] ?? tagSortColumns.name;
  const order = input.sortOrder === "desc" ? desc(sortColumn) : asc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(tags)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(tags).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}


export async function listTagsByEventIds(
  eventIds: string[],
): Promise<Map<string, Tag[]>> {
  const result = new Map<string, Tag[]>();
  if (eventIds.length === 0) {
    return result;
  }

  const rows = await db
    .select({
      eventId: eventTags.eventId,
      tag: tags,
    })
    .from(eventTags)
    .innerJoin(tags, eq(eventTags.tagId, tags.id))
    .where(inArray(eventTags.eventId, eventIds))
    .orderBy(asc(tags.name));

  for (const row of rows) {
    const existing = result.get(row.eventId);
    if (existing) {
      existing.push(row.tag);
    } else {
      result.set(row.eventId, [row.tag]);
    }
  }

  return result;
}

export async function updateTag(
  id: string,
  input: UpdateTagInput,
): Promise<Tag | null> {
  if (Object.keys(input).length === 0) {
    return findTagById(id);
  }
  const [updated] = await db
    .update(tags)
    .set(input)
    .where(eq(tags.id, id))
    .returning();
  return updated ?? null;
}

export async function deactivateTag(id: string): Promise<Tag | null> {
  return updateTag(id, { isActive: false });
}

export async function activateTag(id: string): Promise<Tag | null> {
  return updateTag(id, { isActive: true });
}

export async function hardDeleteTag(id: string): Promise<Tag | null> {
  const [deleted] = await db.delete(tags).where(eq(tags.id, id)).returning();
  return deleted ?? null;
}

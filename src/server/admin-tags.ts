import "server-only";

import { and, asc, count, eq, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  eventTags,
  events,
  findTagById,
  hardDeleteTag,
  tags,
  userTagSubscriptions,
  type Tag,
} from "@/database";
import { db } from "@/server/db";

export interface AdminTagDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string | null;
  isActive: boolean;
  isSystem: boolean;
  eventCount: number;
  subscriberCount: number;
  createdAt: string;
  updatedAt: string;
}

export class TagTaxonomyError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "TagTaxonomyError";
  }
}

const HEX_COLOR_RE = /^#[0-9A-Fa-f]{6}$/;
export const SYSTEM_DRL_COLOR = "#B45309";

function isSystemTag(tag: Pick<Tag, "isSystem" | "slug">): boolean {
  return Boolean(tag.isSystem || tag.slug === "drl");
}

function slugifyTagName(name: string): string {
  const normalized = name
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 50)
    .replace(/-+$/g, "");
  return normalized || "tag";
}

async function getTagCounts(tagIds: string[]): Promise<{
  eventsByTag: Map<string, number>;
  subscribersByTag: Map<string, number>;
}> {
  const eventsByTag = new Map<string, number>();
  const subscribersByTag = new Map<string, number>();
  if (tagIds.length === 0) return { eventsByTag, subscribersByTag };

  const [eventRows, subRows] = await Promise.all([
    db
      .select({ tagId: eventTags.tagId, value: count() })
      .from(eventTags)
      .innerJoin(events, eq(eventTags.eventId, events.id))
      .where(and(inArray(eventTags.tagId, tagIds), isNull(events.deletedAt)))
      .groupBy(eventTags.tagId),
    db
      .select({ tagId: userTagSubscriptions.tagId, value: count() })
      .from(userTagSubscriptions)
      .where(inArray(userTagSubscriptions.tagId, tagIds))
      .groupBy(userTagSubscriptions.tagId),
  ]);

  for (const row of eventRows) eventsByTag.set(row.tagId, Number(row.value));
  for (const row of subRows) subscribersByTag.set(row.tagId, Number(row.value));
  return { eventsByTag, subscribersByTag };
}

function toDto(
  row: Tag,
  eventCount: number,
  subscriberCount: number,
): AdminTagDto {
  const system = isSystemTag(row);
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    color: system ? SYSTEM_DRL_COLOR : row.color,
    isActive: row.isActive,
    isSystem: system,
    eventCount,
    subscriberCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listAdminTags(): Promise<AdminTagDto[]> {
  const rows = await db
    .select()
    .from(tags)
    .orderBy(asc(tags.name));

  const { eventsByTag, subscribersByTag } = await getTagCounts(
    rows.map((row) => row.id),
  );

  return rows
    .map((row) =>
      toDto(
        row,
        eventsByTag.get(row.id) ?? 0,
        subscribersByTag.get(row.id) ?? 0,
      ),
    )
    .sort((a, b) => {
      if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
}

export async function createAdminTag(
  actorId: string,
  input: {
    name?: string;
    description?: string | null;
    color?: string | null;
  },
): Promise<AdminTagDto> {
  const name = (input.name ?? "").trim();
  const fieldErrors: Record<string, string> = {};
  if (!name) {
    fieldErrors.name = "Tag name is required.";
  } else if (name.length > 50) {
    fieldErrors.name = "Tag name must be 50 characters or fewer.";
  }

  const colorRaw = (input.color ?? "#2563EB").trim();
  const color = colorRaw || "#2563EB";
  if (!HEX_COLOR_RE.test(color)) {
    fieldErrors.color = "Enter a valid 6-digit hex color (e.g., #2563EB).";
  }

  const description = input.description?.trim() || null;
  if (description && description.length > 300) {
    fieldErrors.description = "Description must be 300 characters or fewer.";
  }

  if (Object.keys(fieldErrors).length > 0) {
    throw new TagTaxonomyError(
      400,
      "VALIDATION_ERROR",
      Object.values(fieldErrors)[0],
      fieldErrors,
    );
  }

  const slug = slugifyTagName(name);
  const duplicates = await db
    .select({ id: tags.id, name: tags.name, slug: tags.slug })
    .from(tags)
    .where(sql`lower(${tags.name}) = lower(${name}) OR ${tags.slug} = ${slug}`)
    .limit(1);

  if (duplicates.length > 0) {
    throw new TagTaxonomyError(
      409,
      "TAG_EXISTS",
      `Tag "${duplicates[0].name}" already exists.`,
      { name: `A tag named "${duplicates[0].name}" already exists.` },
    );
  }

  const [created] = await db
    .insert(tags)
    .values({
      name,
      slug,
      description,
      color: color.toUpperCase(),
      isActive: true,
      isSystem: false,
      createdBy: actorId,
    })
    .returning();

  return toDto(created, 0, 0);
}

export async function updateAdminTag(
  id: string,
  input: {
    name?: string;
    description?: string | null;
    color?: string | null;
    isActive?: boolean;
  },
): Promise<AdminTagDto> {
  const existing = await findTagById(id);
  if (!existing) {
    throw new TagTaxonomyError(404, "TAG_NOT_FOUND", "Tag not found.");
  }

  if (isSystemTag(existing)) {
    throw new TagTaxonomyError(
      403,
      "SYSTEM_TAG_PROTECTED",
      "Fixed system tag cannot be modified or deactivated.",
    );
  }

  const updates: Partial<typeof tags.$inferInsert> = {};

  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) {
      throw new TagTaxonomyError(400, "VALIDATION_ERROR", "Tag name is required.", {
        name: "Tag name is required.",
      });
    }
    if (name.length > 50) {
      throw new TagTaxonomyError(
        400,
        "VALIDATION_ERROR",
        "Tag name must be 50 characters or fewer.",
        { name: "Tag name must be 50 characters or fewer." },
      );
    }
    const duplicate = await db
      .select({ id: tags.id, name: tags.name })
      .from(tags)
      .where(and(ne(tags.id, id), sql`lower(${tags.name}) = lower(${name})`))
      .limit(1);
    if (duplicate.length > 0) {
      throw new TagTaxonomyError(
        409,
        "TAG_EXISTS",
        `Tag "${duplicate[0].name}" already exists.`,
        { name: `A tag named "${duplicate[0].name}" already exists.` },
      );
    }
    updates.name = name;
  }

  if (input.color !== undefined) {
    const color = input.color === null ? null : input.color.trim();
    if (color && !HEX_COLOR_RE.test(color)) {
      throw new TagTaxonomyError(
        400,
        "VALIDATION_ERROR",
        "Enter a valid 6-digit hex color (e.g., #2563EB).",
        { color: "Enter a valid 6-digit hex color (e.g., #2563EB)." },
      );
    }
    updates.color = color ? color.toUpperCase() : null;
  }

  if (input.isActive !== undefined) {
    updates.isActive = Boolean(input.isActive);
  }

  if (input.description !== undefined) {
    const description = input.description?.trim() || null;
    if (description && description.length > 300) {
      throw new TagTaxonomyError(
        400,
        "VALIDATION_ERROR",
        "Description must be 300 characters or fewer.",
        { description: "Description must be 300 characters or fewer." },
      );
    }
    updates.description = description;
  }

  const [updated] =
    Object.keys(updates).length > 0
      ? await db.update(tags).set(updates).where(eq(tags.id, id)).returning()
      : [existing];

  const { eventsByTag, subscribersByTag } = await getTagCounts([updated.id]);
  return toDto(
    updated,
    eventsByTag.get(updated.id) ?? 0,
    subscribersByTag.get(updated.id) ?? 0,
  );
}

export async function deleteOrDeactivateAdminTag(id: string): Promise<{
  action: "deleted" | "deactivated";
  tag: AdminTagDto;
  affectedEventCount: number;
  affectedSubscriberCount: number;
}> {
  const existing = await findTagById(id);
  if (!existing) {
    throw new TagTaxonomyError(404, "TAG_NOT_FOUND", "Tag not found.");
  }

  if (isSystemTag(existing)) {
    throw new TagTaxonomyError(
      403,
      "SYSTEM_TAG_PROTECTED",
      "Fixed system tag cannot be deleted.",
    );
  }

  const [{ eventsByTag, subscribersByTag }, [anyEventTag]] = await Promise.all([
    getTagCounts([id]),
    db
      .select({ value: count() })
      .from(eventTags)
      .where(eq(eventTags.tagId, id)),
  ]);

  const affectedEventCount = eventsByTag.get(id) ?? 0;
  const affectedSubscriberCount = subscribersByTag.get(id) ?? 0;
  const totalEventRefs = Number(anyEventTag?.value ?? 0);

  if (totalEventRefs > 0 || affectedSubscriberCount > 0) {
    const [deactivated] = await db
      .update(tags)
      .set({ isActive: false })
      .where(eq(tags.id, id))
      .returning();
    return {
      action: "deactivated",
      tag: toDto(deactivated, affectedEventCount, affectedSubscriberCount),
      affectedEventCount,
      affectedSubscriberCount,
    };
  }

  await hardDeleteTag(id);
  return {
    action: "deleted",
    tag: toDto(existing, 0, 0),
    affectedEventCount: 0,
    affectedSubscriberCount: 0,
  };
}

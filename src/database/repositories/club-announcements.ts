import { count, desc, eq } from "drizzle-orm";
import { db } from "../client";
import {
  clubAnnouncements,
  type ClubAnnouncement,
  type NewClubAnnouncement,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
} from "./types";

export async function createClubAnnouncement(
  input: NewClubAnnouncement,
): Promise<ClubAnnouncement> {
  const [created] = await db
    .insert(clubAnnouncements)
    .values(input)
    .returning();
  return created;
}

export async function listClubAnnouncements(
  input: PaginationInput & { clubId: string },
): Promise<Paginated<ClubAnnouncement>> {
  const { page, limit, offset } = normalizePagination(input);
  const where = eq(clubAnnouncements.clubId, input.clubId);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(clubAnnouncements)
      .where(where)
      .orderBy(desc(clubAnnouncements.createdAt), desc(clubAnnouncements.id))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(clubAnnouncements).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

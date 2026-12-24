import { inArray, isNull, and } from "drizzle-orm";
import {
  clubs,
  findClubById,
  findEventById,
  findEventBySlug,
  getEventLifecycleStatus,
  listClubs,
  listCalendarEvents,
  listEventResources,
  listEvents,
  listOverlappingEvents,
  listTags,
  listTagsByEventIds,
  type Club,
  type Event,
  type EventListInput,
  type Tag,
} from "@/database";
import { db } from "@/server/db";
import type { CalendarEvent } from "@/lib/events/calendar";
import type {
  EventClubDto,
  EventDetailDto,
  EventFiltersResponse,
  EventFormat,
  EventResourceDto,
  EventSummaryDto,
  EventTagDto,
  EventsListResponse,
} from "@/lib/events/types";
import { DatabaseUnAccessibleError } from "@/server/error";
import type { EventFilterQuery } from "./eventFilterQuery";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_REGEX.test(value);
}

function deriveEventFormat(event: Event): EventFormat {
  const hasMeetingUrl = Boolean(event.meetingUrl?.trim());
  const hasPhysicalLocation = Boolean(
    event.locationName?.trim() || event.locationAddress?.trim(),
  );
  if (hasMeetingUrl && hasPhysicalLocation) return "Hybrid";
  if (hasMeetingUrl) return "Online";
  return "Offline";
}

function toClubDto(club: Club | undefined): EventClubDto | null {
  if (!club) return null;
  return {
    id: club.id,
    name: club.name,
    slug: club.slug,
    logoUrl: club.logoUrl,
    description: club.description,
    websiteUrl: club.websiteUrl,
    contactEmail: club.contactEmail,
  };
}

function toTagDto(tag: Tag): EventTagDto {
  return {
    id: tag.id,
    name: tag.name,
    slug: tag.slug,
    color: tag.color,
  };
}

async function enrichEvents(rows: Event[]): Promise<EventSummaryDto[]> {
  if (rows.length === 0) return [];

  const eventIds = rows.map((row) => row.id);
  const clubIds = Array.from(
    new Set(rows.map((row) => row.clubId).filter((id): id is string => Boolean(id))),
  );

  const [clubRows, tagsByEventId] = await Promise.all([
    clubIds.length > 0
      ? db
          .select()
          .from(clubs)
          .where(and(inArray(clubs.id, clubIds), isNull(clubs.deletedAt)))
      : Promise.resolve([] as Club[]),
    listTagsByEventIds(eventIds),
  ]);

  const clubsById = new Map(clubRows.map((club) => [club.id, club]));
  const now = new Date();

  return rows.map((row) => {
    const rawTags = tagsByEventId.get(row.id) ?? [];
    const tagDtos = rawTags.map(toTagDto);
    const hasDrl = tagDtos.some((t) => t.slug === "drl");
    const categoryTag = tagDtos.find((t) => t.slug !== "drl");

    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      bannerUrl: row.bannerUrl,
      startAt: row.startAt?.toISOString() ?? null,
      endAt: row.endAt?.toISOString() ?? null,
      registrationDeadline: row.registrationDeadline
        ? row.registrationDeadline.toISOString()
        : null,
      locationName: row.locationName,
      locationAddress: row.locationAddress,
      meetingUrl: row.meetingUrl,
      registrationUrl: row.registrationUrl,
      publicationStatus: row.publicationStatus,
      lifecycle: getEventLifecycleStatus(row, now),
      format: deriveEventFormat(row),
      hasDrl: hasDrl || Boolean(row.drlCategory),
      capacity: row.capacity ?? null,
      drlPoints: row.drlPoints ?? null,
      drlCategory: (row.drlCategory as EventSummaryDto["drlCategory"]) ?? null,
      deletionReason: row.deletionReason ?? null,
      category: categoryTag?.name ?? "Event",
      club: row.clubId ? toClubDto(clubsById.get(row.clubId)) : null,
      tags: tagDtos,
    };
  });
}

function mapSort(sort: EventFilterQuery["sort"]): {
  sortBy: EventListInput["sortBy"];
  sortOrder: EventListInput["sortOrder"];
} {
  switch (sort) {
    case "latest":
      return { sortBy: "startAt", sortOrder: "desc" };
    case "title":
      return { sortBy: "title", sortOrder: "asc" };
    case "soonest":
    default:
      return { sortBy: "startAt", sortOrder: "asc" };
  }
}

export const EventService = {
  async getCalendarWindow(startAt: Date, endAt: Date): Promise<CalendarEvent[]> {
    const rows = await listCalendarEvents(startAt, endAt);
    const summaries = await enrichEvents(rows.map(row => row.event));
    return summaries.flatMap((event, i) => {
      const { startAt, endAt } = event;
      if (!startAt || !endAt) return [];
      return [{ ...event, startAt, endAt, overlaps: rows[i].overlaps }];
    });
  },

  async listPublicEvents(filters: EventFilterQuery): Promise<EventsListResponse> {
    try {
      const tagIds: string[] = [];
      const tagSlugs: string[] = [];

      for (const value of filters.tags ?? []) {
        if (isUuid(value)) {
          tagIds.push(value);
        } else {
          tagSlugs.push(value);
        }
      }

      if (filters.drlOnly) {
        tagSlugs.push("drl");
      }

      let startsAfter = filters.startsAfter;
      let startsBefore = filters.startsBefore;

      if (!startsAfter && !startsBefore && filters.dateWindow && filters.dateWindow !== "all") {
        const now = new Date();
        const days = filters.dateWindow === "week" ? 7 : 30;
        startsAfter = now;
        startsBefore = new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
      }

      const { sortBy, sortOrder } = mapSort(filters.sort);

      const query: EventListInput = {
        page: filters.page,
        limit: filters.limit,
        sortBy,
        sortOrder,
        search: filters.keyword,
        publicationStatus: "published",
        lifecycle: filters.lifecycle,
        clubId: filters.club && isUuid(filters.club) ? filters.club : undefined,
        clubSlug: filters.club && !isUuid(filters.club) ? filters.club : undefined,
        tagIds: tagIds.length > 0 ? tagIds : undefined,
        tagSlugs: tagSlugs.length > 0 ? Array.from(new Set(tagSlugs)) : undefined,
        startsAfter,
        startsBefore,
        includeDeleted: false,
        verifiedClubsOnly: true,
      };

      const paginated = await listEvents(query);
      const data = await enrichEvents(paginated.items);

      return {
        data,
        meta: {
          total: paginated.total,
          page: paginated.page,
          limit: paginated.limit,
          totalPages: paginated.totalPages,
        },
      };
    } catch (err) {
      throw new DatabaseUnAccessibleError(
        err instanceof Error ? err.message : "Database query failed",
      );
    }
  },

  async getPublicEventByIdOrSlug(
    idOrSlug: string,
  ): Promise<EventDetailDto | null> {
    try {
      const event = isUuid(idOrSlug)
        ? await findEventById(idOrSlug)
        : await findEventBySlug(idOrSlug);

      if (
        !event ||
        (event.publicationStatus !== "published" &&
          event.publicationStatus !== "cancelled")
      ) {
        return null;
      }

      if (event.clubId) {
        const club = await findClubById(event.clubId);
        if (!club || club.status !== "verified") {
          return null;
        }
      }

      const [summary] = await enrichEvents([event]);
      if (!summary) {
        return null;
      }

      const primaryTagSlug = summary.tags.find((t) => t.slug !== "drl")?.slug;

      const [resourcesResult, relatedByTag] = await Promise.all([
        listEventResources({
          eventId: event.id,
          limit: 50,
          sortBy: "sortOrder",
          sortOrder: "asc",
        }),
        primaryTagSlug
          ? listEvents({
              publicationStatus: "published",
              tagSlugs: [primaryTagSlug],
              excludeId: event.id,
              limit: 3,
              sortBy: "startAt",
              sortOrder: "asc",
              verifiedClubsOnly: true,
            })
          : Promise.resolve(null),
      ]);

      let relatedRows = relatedByTag?.items ?? [];
      if (relatedRows.length === 0 && event.clubId) {
        const relatedByClub = await listEvents({
          publicationStatus: "published",
          clubId: event.clubId,
          excludeId: event.id,
          limit: 3,
          sortBy: "startAt",
          sortOrder: "asc",
          verifiedClubsOnly: true,
        });
        relatedRows = relatedByClub.items;
      }

      const relatedEvents = await enrichEvents(relatedRows);

      const resources: EventResourceDto[] = resourcesResult.items.map((item) => ({
        id: item.id,
        resourceType: item.resourceType,
        title: item.title,
        url: item.url,
        description: item.description,
        sortOrder: item.sortOrder,
      }));

      return {
        ...summary,
        publishedAt: event.publishedAt ? event.publishedAt.toISOString() : null,
        cancelledAt: event.cancelledAt ? event.cancelledAt.toISOString() : null,
        createdAt: event.createdAt.toISOString(),
        updatedAt: event.updatedAt.toISOString(),
        resources,
        relatedEvents,
      };
    } catch (err) {
      throw new DatabaseUnAccessibleError(
        err instanceof Error ? err.message : "Database query failed",
      );
    }
  },

  async getFilterOptions(): Promise<EventFiltersResponse["data"]> {
    try {
      const [tagsResult, clubsResult] = await Promise.all([
        listTags({
          isActive: true,
          limit: 100,
          sortBy: "name",
          sortOrder: "asc",
        }),
        listClubs({
          status: "verified",
          limit: 100,
          sortBy: "name",
          sortOrder: "asc",
        }),
      ]);

      return {
        tags: tagsResult.items.map(toTagDto),
        clubs: clubsResult.items.map((club) => ({
          id: club.id,
          name: club.name,
          slug: club.slug,
          logoUrl: club.logoUrl,
        })),
      };
    } catch (err) {
      throw new DatabaseUnAccessibleError(
        err instanceof Error ? err.message : "Database query failed",
      );
    }
  },

  async findConflictingEvents(params: {
    startAt: Date;
    endAt: Date;
    excludeEventId?: string;
  }): Promise<EventSummaryDto[]> {
    try {
      const rows = await listOverlappingEvents({
        startAt: params.startAt,
        endAt: params.endAt,
        excludeEventId: params.excludeEventId,
        publicationStatus: "published",
        verifiedClubsOnly: true,
      });
      return enrichEvents(rows);
    } catch (err) {
      throw new DatabaseUnAccessibleError(
        err instanceof Error ? err.message : "Database query failed",
      );
    }
  },
};

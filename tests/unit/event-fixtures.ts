import type { ManagedClubOption, OrganizerEventDetailDto } from "@/lib/events/types";

export const club: ManagedClubOption = { id: "club-1", name: "Robotics Club", slug: "robotics", status: "verified", logoUrl: null };
export const tag = { id: "tag-1", name: "Workshop", slug: "workshop", color: null };
export const draft: OrganizerEventDetailDto = {
  id: "event-1", slug: "robotics-workshop", title: "Robotics workshop", description: "Meet the robotics team.",
  bannerUrl: null, startAt: "2099-01-02T02:00:00Z", endAt: "2099-01-02T03:00:00Z", registrationDeadline: null,
  locationName: "Lab A", locationAddress: null, meetingUrl: null, registrationUrl: null, capacity: null,
  publicationStatus: "draft", lifecycle: "upcoming", format: "Offline", hasDrl: false, category: "Workshop", club: null,
  tags: [tag], clubId: club.id, registeredCount: 0, syncedCalendarCount: 0, canHardDelete: true, isArchived: false,
  createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", publishedAt: null, cancelledAt: null,
  updatedByName: null, createdByName: null, resources: [], auditLogs: [],
};

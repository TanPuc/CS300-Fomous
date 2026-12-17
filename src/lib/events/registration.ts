import {
  formatEventDateLabel,
  formatEventTimeRange,
  formatLocationSummary,
} from "@/lib/events/format";
import type { EventSummaryDto } from "@/lib/events/types";
import type { EventDetails as RegistrationEventDetails } from "@/types/registration";

export function toRegistrationEvent(
  event: EventSummaryDto,
): RegistrationEventDetails {
  return {
    id: event.id,
    slug: event.slug,
    title: event.title,
    dateDisplay: formatEventDateLabel(event.startAt),
    timeDisplay: formatEventTimeRange(event.startAt, event.endAt),
    startIso: event.startAt,
    endIso: event.endAt,
    location: formatLocationSummary(event),
    tags: [
      ...event.tags
        .filter((tag) => tag.slug !== "drl")
        .map((tag) => ({
          label: tag.name,
          variant: "default" as const,
        })),
      ...(event.hasDrl
        ? [{ label: "DRL", variant: "highlight" as const }]
        : []),
    ],
    conflict: null,
  };
}

import { EVENT_TIMEZONE } from "./format";
import type { EventSummaryDto } from "./types";

export type CalendarView = "month" | "week" | "day";
export type CalendarEvent = EventSummaryDto & {
  startAt: string;
  endAt: string;
  overlaps: boolean;
};

const DAY = 86_400_000;
const campusDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: EVENT_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function todayKey(now = new Date()) {
  return campusDate.format(now);
}

// Civil-date arithmetic uses UTC to stay independent of the browser's timezone.
function civil(key: string) {
  return new Date(key + "T00:00:00Z");
}
function keyOf(date: Date) {
  return date.toISOString().slice(0, 10);
}
export function validDate(value: string | null): value is string {
  if (!value || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(value)) return false;
  const date = civil(value);
  return Number.isFinite(+date) && keyOf(date) === value;
}
export function addDays(key: string, count: number) {
  return keyOf(new Date(+civil(key) + count * DAY));
}
export function midnight(key: string) {
  return Date.parse(key + "T00:00:00+07:00");
}
export function moveDate(key: string, view: CalendarView, step: number) {
  if (view !== "month") return addDays(key, step * (view === "week" ? 7 : 1));
  const date = civil(key);
  const target = new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + step + 1, 0),
  );
  target.setUTCDate(Math.min(date.getUTCDate(), target.getUTCDate()));
  return keyOf(target);
}
export function calendarPeriod(anchor: string, view: CalendarView) {
  const first = view === "month" ? anchor.slice(0, 8) + "01" : anchor;
  const offset = (civil(first).getUTCDay() + 6) % 7;
  const start = view === "day" ? first : addDays(first, -offset);
  let count = view === "day" ? 1 : 7;
  if (view === "month") {
    const monthDays =
      (+civil(moveDate(first, "month", 1)) - +civil(first)) / DAY;
    count = Math.ceil((offset + monthDays) / 7) * 7;
  }
  return {
    start,
    end: addDays(start, count),
    days: Array.from({ length: count }, (_, i) => addDays(start, i)),
  };
}
export function dateLabel(key: string, options: Intl.DateTimeFormatOptions) {
  return civil(key).toLocaleDateString("en-GB", {
    ...options,
    timeZone: "UTC",
  });
}
export function clockLabel(iso: string) {
  return new Date(iso).toLocaleTimeString("en-GB", {
    timeZone: EVENT_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function daySegments(day: string, events: CalendarEvent[]) {
  const start = midnight(day);
  const segments = events
    .filter(
      (event) =>
        Date.parse(event.startAt) < start + DAY &&
        Date.parse(event.endAt) > start,
    )
    .map((event) => ({
      event,
      from: Math.max(0, (Date.parse(event.startAt) - start) / 60000),
      to: Math.min(1440, (Date.parse(event.endAt) - start) / 60000),
      lane: 0,
      lanes: 1,
    }))
    .sort(
      (a, b) =>
        a.from - b.from || b.to - a.to || a.event.id.localeCompare(b.event.id),
    );
  let groupStart = 0;
  let groupEnd = 0;
  let laneEnds: number[] = [];
  function finishGroup(stop: number) {
    for (let i = groupStart; i < stop; i++) segments[i].lanes = laneEnds.length;
  }
  segments.forEach((segment, i) => {
    if (segment.from >= groupEnd) {
      finishGroup(i);
      groupStart = i;
      laneEnds = [];
    }
    const free = laneEnds.findIndex((end) => end <= segment.from);
    segment.lane = free < 0 ? laneEnds.length : free;
    laneEnds[segment.lane] = segment.to;
    groupEnd = Math.max(groupEnd, segment.to);
  });
  finishGroup(segments.length);
  return segments;
}

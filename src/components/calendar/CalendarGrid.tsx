import Link from "next/link";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import {
  clockLabel,
  dateLabel,
  daySegments,
  midnight,
  type CalendarEvent,
  type CalendarView,
} from "@/lib/events/calendar";
import {
  formatEventDateFull,
  formatEventTimeRange,
  formatLocationSummary,
  getLifecycleLabel,
  isRegistrationDeadlinePassed,
} from "@/lib/events/format";
import type { EventTagDto } from "@/lib/events/types";
import { FollowableTagChip } from "../subscriptions/FollowableTagChip";
import styles from "./EventCalendar.module.css";

export const COLORS = {
  Club: "#003f88",
  Seminar: "#08786f",
  Workshop: "#793fa0",
  Application: "#5b626b",
  ĐRL: "#b45309",
};
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function eventColor(event: CalendarEvent) {
  if (event.hasDrl) return COLORS.ĐRL;
  for (const name of ["Seminar", "Workshop", "Application"] as const) {
    if (event.tags.some((tag) => tag.slug === name.toLowerCase()))
      return COLORS[name];
  }
  return COLORS.Club;
}

type Preview = {
  event: CalendarEvent;
  trigger: HTMLButtonElement;
  pinned: boolean;
};
export default function CalendarGrid({
  days,
  view,
  anchor,
  today,
  events,
  registeredEventIds,
  cancellingEventId,
  followedTagIds,
  pendingTagIds,
  onToggleTag,
  onStartRegistration,
  onUnregister,
}: {
  days: string[];
  view: CalendarView;
  anchor: string;
  today: string;
  events: CalendarEvent[];
  registeredEventIds?: Set<string>;
  cancellingEventId?: string | null;
  followedTagIds?: ReadonlySet<string>;
  pendingTagIds?: ReadonlySet<string>;
  onToggleTag?: (tag: Pick<EventTagDto, "id" | "name" | "slug">) => void;
  onStartRegistration?: (event: CalendarEvent) => void;
  onUnregister?: (eventId: string) => void;
}) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const restoring = useRef(false);
  const cancel = () => clearTimeout(timer.current);
  const dismiss = useCallback(
    (restore: boolean) => {
      clearTimeout(timer.current);
      if (restore && preview) {
        restoring.current = true;
        preview.trigger.focus({ preventScroll: true });
        restoring.current = false;
      }
      setPreview(null);
    },
    [preview],
  );

  useEffect(() => () => clearTimeout(timer.current), []);
  useLayoutEffect(() => {
    if (!preview || !panel.current) return;
    const popup = panel.current;
    function position() {
      if (!preview) return;
      const box = preview.trigger.getBoundingClientRect();
      const left = Math.min(
        Math.max(8, box.left),
        window.innerWidth - popup.offsetWidth - 8,
      );
      const below = box.bottom + 4;
      const top =
        below + popup.offsetHeight <= window.innerHeight - 8
          ? below
          : Math.max(8, box.top - popup.offsetHeight - 4);
      popup.style.left = left + "px";
      popup.style.top = top + "px";
    }
    position();
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !popup.contains(event.target) &&
        !preview.trigger.contains(event.target)
      )
        dismiss(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") dismiss(true);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    window.addEventListener("resize", position);
    window.addEventListener("scroll", position, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
      window.removeEventListener("resize", position);
      window.removeEventListener("scroll", position, true);
    };
  }, [preview, dismiss]);

  function open(
    event: CalendarEvent,
    trigger: HTMLButtonElement,
    pinned: boolean,
  ) {
    cancel();
    if (!restoring.current) setPreview({ event, trigger, pinned });
  }
  function leave() {
    cancel();
    if (!preview?.pinned)
      timer.current = setTimeout(() => setPreview(null), 220);
  }
  function block(event: CalendarEvent, day: string, geometry?: CSSProperties) {
    const active =
      preview?.event.id === event.id && preview.trigger.dataset.day === day;
    const startLabel =
      Date.parse(event.startAt) < midnight(day)
        ? "Continues"
        : clockLabel(event.startAt);
    return (
      <button
        key={event.id}
        className={styles.event}
        data-event={event.slug}
        data-day={day}
        style={{ backgroundColor: eventColor(event), ...geometry }}
        aria-haspopup="dialog"
        aria-expanded={active}
        aria-controls={active ? "calendar-preview" : undefined}
        onPointerEnter={(e) => {
          if (e.pointerType === "mouse") open(event, e.currentTarget, false);
        }}
        onPointerLeave={leave}
        onFocus={(e) => open(event, e.currentTarget, false)}
        onBlur={(e) => {
          if (!panel.current?.contains(e.relatedTarget)) leave();
        }}
        onClick={(e) => open(event, e.currentTarget, true)}
        onKeyDown={(e) => {
          if (
            e.key === "Enter" ||
            e.key === " " ||
            (active && e.key === "Tab" && !e.shiftKey)
          ) {
            e.preventDefault();
            open(event, e.currentTarget, true);
            requestAnimationFrame(() =>
              panel.current
                ?.querySelector<HTMLButtonElement>("button")
                ?.focus(),
            );
          }
        }}
      >
        <span>
          {startLabel} {event.title}
        </span>
        {event.overlaps && (
          <b className={styles.warning} aria-label="Overlaps another event">
            !
          </b>
        )}
      </button>
    );
  }

  const event = preview?.event;
  const isClosed = event
    ? event.lifecycle === "archived" ||
      isRegistrationDeadlinePassed(event.registrationDeadline)
    : false;
  const isRegistered = event
    ? (registeredEventIds?.has(event.id) ?? false)
    : false;
  const isCancelling = event ? cancellingEventId === event.id : false;
  return (
    <>
      <div
        className={styles.scroll}
        tabIndex={0}
        role="region"
        aria-label={view + " calendar"}
      >
        {view === "month" ? (
          <div className={styles.month}>
            {WEEKDAYS.map((day) => (
              <div className={styles.weekday} key={day}>
                {day}
              </div>
            ))}
            {days.map((day) => (
              <div
                className={styles.cell}
                key={day}
                data-date={day}
                data-outside={day.slice(0, 7) !== anchor.slice(0, 7)}
              >
                <time
                  dateTime={day}
                  aria-current={day === today ? "date" : undefined}
                >
                  {Number(day.slice(-2))}
                </time>
                {daySegments(day, events).map(({ event }) => block(event, day))}
              </div>
            ))}
          </div>
        ) : (
          <div
            className={styles.timeline}
            style={{
              gridTemplateColumns: `3.8rem repeat(${days.length}, minmax(${view === "week" ? "95px" : "160px"}, 1fr))`,
            }}
          >
            <div className={styles.weekday}>GMT+7</div>
            {days.map((day) => (
              <div key={day} className={styles.weekday}>
                {dateLabel(day, {
                  weekday: "short",
                  day: "numeric",
                  month: "short",
                })}
              </div>
            ))}
            <div aria-hidden="true">
              {HOURS.map((hour) => (
                <div key={hour} className={styles.hour}>
                  {String(hour).padStart(2, "0")}:00
                </div>
              ))}
            </div>
            {days.map((day) => (
              <div key={day} data-date={day} className={styles.track}>
                {daySegments(day, events).map(
                  ({ event, from, to, lane, lanes }) =>
                    block(event, day, {
                      top: (from / 1440) * 100 + "%",
                      height: ((to - from) / 1440) * 100 + "%",
                      left: (lane / lanes) * 100 + "%",
                      width: `calc(${100 / lanes}% - 2px)`,
                    }),
                )}
              </div>
            ))}
          </div>
        )}
      </div>
      {event && (
        <div
          ref={panel}
          id="calendar-preview"
          role="dialog"
          aria-labelledby="preview-title"
          className={styles.preview}
          onPointerEnter={cancel}
          onPointerLeave={leave}
          onFocus={cancel}
          onBlur={(e) => {
            if (
              !e.currentTarget.contains(e.relatedTarget) &&
              e.relatedTarget !== preview?.trigger
            )
              dismiss(false);
          }}
        >
          <div className={styles.previewHead}>
            <span>{getLifecycleLabel(event.lifecycle)}</span>
            <button aria-label="Close preview" onClick={() => dismiss(true)}>
              ×
            </button>
          </div>
          <h2 id="preview-title">{event.title}</h2>
          <p>
            {formatEventDateFull(event.startAt)} ·{" "}
            {formatEventTimeRange(event.startAt, event.endAt)}
          </p>
          <p>{formatLocationSummary(event)}</p>
          <p>
            {event.club ? (
              <Link
                href={`/clubs/${event.club.slug}`}
                className={styles.previewClubLink}
              >
                {event.club.name}
              </Link>
            ) : (
              "Host club unavailable"
            )}
          </p>
          <div className={styles.tags}>
            {event.tags.map((tag) =>
              onToggleTag ? (
                <FollowableTagChip
                  key={tag.id}
                  tag={tag}
                  tone={tag.slug === "drl" ? "drl" : "neutral"}
                  isFollowed={Boolean(followedTagIds?.has(tag.id))}
                  isPending={Boolean(pendingTagIds?.has(tag.id))}
                  onToggleFollow={onToggleTag}
                />
              ) : (
                <span key={tag.id} className={styles.staticTag}>
                  {tag.name}
                </span>
              ),
            )}
          </div>
          <div className={styles.controls}>
            {isClosed ? (
              <button
                type="button"
                disabled
                title={
                  event.lifecycle === "archived"
                    ? "This event has already ended."
                    : "Registration deadline has passed."
                }
              >
                Closed
              </button>
            ) : isRegistered ? (
              <button
                type="button"
                className={styles.unregister}
                disabled={isCancelling}
                onClick={() => onUnregister?.(event.id)}
              >
                {isCancelling ? "Cancelling..." : "Unregister"}
              </button>
            ) : (
              <button
                type="button"
                className={styles.register}
                onClick={() => {
                  dismiss(false);
                  onStartRegistration?.(event);
                }}
              >
                Register
              </button>
            )}
            <Link href={"/events/" + event.slug}>View details</Link>
          </div>
        </div>
      )}
    </>
  );
}

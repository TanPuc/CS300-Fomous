"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import { fetchCalendar } from "@/lib/api/events";
import { useEventFilters } from "@/hooks/useEventFilters";
import { useTagSubscriptions } from "@/hooks/useTagSubscriptions";
import {
  calendarPeriod,
  dateLabel,
  moveDate,
  todayKey,
  validDate,
  type CalendarEvent,
  type CalendarView,
} from "@/lib/events/calendar";
import { toRegistrationEvent } from "@/lib/events/registration";
import type { RegistrationStep } from "@/types/registration";
import type { AppRole } from "@/lib/rbac";
import TopNavbar from "../shared/TopNavbar";
import SiteFooter from "../shared/SiteFooter";
import { RegistrationFlowModal } from "../registration/RegistrationFlowModal";
import { SubscriptionToast } from "../subscriptions/SubscriptionToast";
import CalendarGrid, { COLORS } from "./CalendarGrid";
import styles from "./EventCalendar.module.css";

function subscribeToLocation(change: () => void) {
  window.addEventListener("popstate", change);
  window.addEventListener("calendar-location", change);
  return () => {
    window.removeEventListener("popstate", change);
    window.removeEventListener("calendar-location", change);
  };
}
const readLocation = () => window.location.search;
const subscribeNoop = () => () => {};
const readToday = () => todayKey();

type EventCalendarProps = {
  role?: AppRole;
  isAuthenticated?: boolean;
  hasGoogleCalendarLinked?: boolean;
  initialRegisteredEventIds?: string[];
  initialFollowedTagIds?: string[];
};

export default function EventCalendar({
  role = "guest",
  isAuthenticated = false,
  hasGoogleCalendarLinked = false,
  initialRegisteredEventIds = [],
  initialFollowedTagIds = [],
}: EventCalendarProps) {
  const initialParams = useSearchParams();
  const [registeredEventIds, setRegisteredEventIds] = useState(
    () => new Set(initialRegisteredEventIds),
  );
  const {
    followedTagIds,
    pendingTagIds,
    toast,
    dismissToast,
    toggleTagFollow,
  } = useTagSubscriptions(initialFollowedTagIds, isAuthenticated);
  const [cancellingEventId, setCancellingEventId] = useState<string | null>(
    null,
  );
  const [manualModalEvent, setManualModalEvent] =
    useState<CalendarEvent | null>(null);
  const [oauthReturn, setOauthReturn] = useState<{
    eventId: string;
    step: RegistrationStep;
    calendarLinked: boolean;
    justConnected: boolean;
  } | null>(() => {
    const eventId = initialParams.get("eventId");
    const calendarLinked = initialParams.get("calendarLinked") === "true";
    const calendarError = initialParams.get("calendarError");
    if (!eventId || (!calendarLinked && !calendarError)) return null;
    return {
      eventId,
      step: calendarLinked ? "REMINDER" : "CONNECT_FAILED",
      calendarLinked,
      justConnected: calendarLinked,
    };
  });
  // Native history updates are synchronous. Reading that snapshot keeps the
  // controlled search field responsive while Next processes its transition.
  const location = useSyncExternalStore(subscribeToLocation, readLocation, () =>
    initialParams.toString(),
  );
  const params = new URLSearchParams(location);
  const value = params.get("view");
  const view: CalendarView =
    value === "week" || value === "day" ? value : "month";
  const date = params.get("date");
  const today = useSyncExternalStore(
    subscribeNoop,
    readToday,
    () => "1970-01-01",
  );
  const anchor = validDate(date) ? date : today;
  const period = calendarPeriod(anchor, view);
  const query = params.get("q") ?? "";
  const selected = params.getAll("tag");
  const taxonomy = useEventFilters();
  const [attempt, retry] = useState(0);
  const key = [view, anchor, attempt].join("/");
  const [result, setResult] = useState<{
    key: string;
    events: CalendarEvent[];
    failed?: boolean;
  }>();
  useEffect(() => {
    const controller = new AbortController();
    fetchCalendar(anchor, view, controller.signal)
      .then(({ data }) => {
        if (!controller.signal.aborted) setResult({ key, events: data });
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setResult({ key, events: [], failed: true });
      });
    return () => controller.abort();
  }, [anchor, view, key]);

  function update(
    changes: {
      view?: CalendarView;
      date?: string;
      q?: string;
      tags?: string[];
    },
    replace = false,
  ) {
    const next = new URLSearchParams(window.location.search);
    next.set("view", changes.view ?? view);
    next.set("date", changes.date ?? anchor);
    if (changes.q !== undefined) {
      if (changes.q) next.set("q", changes.q);
      else next.delete("q");
    }
    if (changes.tags) {
      next.delete("tag");
      changes.tags.forEach((tag) => next.append("tag", tag));
    }
    const url = "/calendar?" + next;
    if (replace) window.history.replaceState(null, "", url);
    else window.history.pushState(null, "", url);
    window.dispatchEvent(new Event("calendar-location"));
  }

  const loaded = result?.key === key;
  const events = loaded ? result.events : [];
  const returnedModalEvent = oauthReturn
    ? (events.find((item) => item.id === oauthReturn.eventId) ?? null)
    : null;
  const activeModalEvent = manualModalEvent ?? returnedModalEvent;
  const isOauthReturnModal = !manualModalEvent && Boolean(returnedModalEvent);

  async function handleUnregister(eventId: string) {
    setCancellingEventId(eventId);
    try {
      const res = await fetch(
        `/api/events/register?eventId=${encodeURIComponent(eventId)}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        setRegisteredEventIds((prev) => {
          const next = new Set(prev);
          next.delete(eventId);
          return next;
        });
      }
    } finally {
      setCancellingEventId(null);
    }
  }
  const keyword = query.trim().toLocaleLowerCase();
  const visible = events.filter((event) => {
    const tags = event.tags.map((tag) => tag.slug);
    if (!selected.every((slug) => tags.includes(slug))) return false;
    return (
      !keyword ||
      [
        event.title,
        event.slug,
        event.description,
        event.locationName,
        event.locationAddress,
        event.club?.name,
        ...event.tags.map((tag) => tag.name),
      ].some((field) => field?.toLocaleLowerCase().includes(keyword))
    );
  });

  const title =
    view === "month"
      ? dateLabel(anchor, { month: "long", year: "numeric" })
      : view === "day"
        ? dateLabel(anchor, {
            weekday: "short",
            day: "numeric",
            month: "long",
            year: "numeric",
          })
        : dateLabel(period.start, { day: "numeric", month: "short" }) +
          " – " +
          dateLabel(period.days[6], {
            day: "numeric",
            month: "short",
            year: "numeric",
          });
  const empty = selected.length
    ? "No events match all selected tags."
    : keyword
      ? "No matching events found."
      : "No campus events scheduled for this period.";
  function toggle(slug: string) {
    update({
      tags: selected.includes(slug)
        ? selected.filter((tag) => tag !== slug)
        : [...selected, slug],
    });
  }
  return (
    <div className={styles.page}>
      <TopNavbar
        role={role}
        calendar
        searchValue={query}
        onSearchChange={(q) => update({ q }, true)}
      />
      <main className={styles.main}>
        <div className={styles.toolbar}>
          <div className={styles.controls}>
            <h1>{title}</h1>
            <button
              aria-label={`Previous ${view}`}
              onClick={() => update({ date: moveDate(anchor, view, -1) })}
            >
              ‹
            </button>
            <button onClick={() => update({ date: today })}>Today</button>
            <button
              aria-label={`Next ${view}`}
              onClick={() => update({ date: moveDate(anchor, view, 1) })}
            >
              ›
            </button>
          </div>
          <div className={styles.controls}>
            <div
              className={styles.segmented}
              aria-label="Calendar display"
              role="group"
            >
              {(["month", "week", "day"] as const).map((mode) => (
                <button
                  key={mode}
                  aria-pressed={view === mode}
                  onClick={() => update({ view: mode })}
                >
                  {mode}
                </button>
              ))}
            </div>
            <nav className={styles.segmented} aria-label="Event view">
              <Link href="/events">Grid</Link>
              <Link aria-current="page" href="/calendar">
                Calendar
              </Link>
            </nav>
          </div>
        </div>
        <div className={styles.legendRow}>
          <div className={styles.legend}>
            <span>Legend:</span>
            {Object.entries(COLORS).map(([label, color]) => (
              <span key={label}>
                <i style={{ background: color }} />
                {label}
              </span>
            ))}
            <span>
              <b className={styles.warning}>!</b> Overlaps another event
            </span>
          </div>
          <label
            className={styles.registered}
            title="Attendance tracking is unavailable."
          >
            <input
              type="checkbox"
              role="switch"
              disabled
              aria-describedby="attendance-info"
            />{" "}
            My registered events only
            <span id="attendance-info" className={styles.srOnly}>
              Attendance tracking is unavailable.
            </span>
          </label>
        </div>
        <div className={styles.filterRow}>
          <details className={styles.filter}>
            <summary>Filter by tags</summary>
            <div className={styles.choices}>
              {taxonomy.isLoading && "Loading tags…"}
              {taxonomy.error && "Unable to load tags."}
              {taxonomy.tags.map((tag) => (
                <label key={tag.id}>
                  <input
                    type="checkbox"
                    checked={selected.includes(tag.slug)}
                    onChange={() => toggle(tag.slug)}
                  />
                  {tag.name}
                </label>
              ))}
            </div>
          </details>
          {selected.map((slug) => (
            <button
              key={slug}
              aria-label={"Remove " + slug}
              onClick={() => toggle(slug)}
            >
              {taxonomy.tags.find((tag) => tag.slug === slug)?.name ?? slug} ×
            </button>
          ))}
          {selected.length > 0 && (
            <button onClick={() => update({ tags: [] })}>
              Clear All Filters
            </button>
          )}
          {query && (
            <button onClick={() => update({ q: "" })}>Clear search</button>
          )}
          <span role="status">
            {!loaded
              ? "Loading events…"
              : result.failed
                ? ""
                : visible.length +
                  (visible.length === 1 ? " event" : " events")}
          </span>
        </div>
        {loaded && result.failed ? (
          <div className={styles.notice} role="alert">
            Unable to load the event calendar.{" "}
            <button onClick={() => retry((n) => n + 1)}>Retry</button>
          </div>
        ) : (
          loaded && !visible.length && <p className={styles.notice}>{empty}</p>
        )}
        <CalendarGrid
          key={[key, query, ...selected].join("|")}
          days={period.days}
          anchor={anchor}
          today={today}
          view={view}
          events={visible}
          registeredEventIds={registeredEventIds}
          cancellingEventId={cancellingEventId}
          followedTagIds={followedTagIds}
          pendingTagIds={pendingTagIds}
          onToggleTag={toggleTagFollow}
          onStartRegistration={(event) => setManualModalEvent(event)}
          onUnregister={handleUnregister}
        />
      </main>
      {activeModalEvent && (
        <RegistrationFlowModal
          key={`${activeModalEvent.id}-${isOauthReturnModal ? (oauthReturn?.step ?? "return") : "manual"}`}
          isOpen
          onClose={() => {
            setManualModalEvent(null);
            if (isOauthReturnModal) setOauthReturn(null);
          }}
          event={toRegistrationEvent(activeModalEvent)}
          isAuthenticated={isAuthenticated}
          hasGoogleCalendarLinked={
            hasGoogleCalendarLinked || Boolean(oauthReturn?.calendarLinked)
          }
          initialStep={isOauthReturnModal ? oauthReturn?.step : undefined}
          autoRegisterOnReturn={isOauthReturnModal}
          justConnected={
            isOauthReturnModal ? Boolean(oauthReturn?.justConnected) : false
          }
          onRegistered={() =>
            setRegisteredEventIds((prev) =>
              new Set(prev).add(activeModalEvent.id),
            )
          }
          onUnregistered={() =>
            setRegisteredEventIds((prev) => {
              const next = new Set(prev);
              next.delete(activeModalEvent.id);
              return next;
            })
          }
        />
      )}
      <SiteFooter />
      <SubscriptionToast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

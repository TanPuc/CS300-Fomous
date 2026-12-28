"use client";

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
import type { EventTagDto } from "@/lib/events/types";
import type { RegistrationStep } from "@/types/registration";
import type { AppRole } from "@/lib/rbac";
import ClearFiltersButton from "../shared/ClearFiltersButton";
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
  embedded?: boolean;
  externalQuery?: string;
  onClearQuery?: () => void;
  isAuthenticated?: boolean;
  hasGoogleCalendarLinked?: boolean;
  initialRegisteredEventIds?: string[];
  initialFollowedTagIds?: string[];
  externalRegisteredEventIds?: Set<string>;
  onRegisteredEvent?: (eventId: string) => void;
  onUnregisteredEvent?: (eventId: string) => void;
  externalFollowedTagIds?: ReadonlySet<string>;
  externalPendingTagIds?: ReadonlySet<string>;
  onExternalToggleTag?: (tag: Pick<EventTagDto, "id" | "name" | "slug">) => void;
};

export default function EventCalendar({
  role = "guest",
  embedded = false,
  externalQuery,
  onClearQuery,
  isAuthenticated = false,
  hasGoogleCalendarLinked = false,
  initialRegisteredEventIds = [],
  initialFollowedTagIds = [],
  externalRegisteredEventIds,
  onRegisteredEvent,
  onUnregisteredEvent,
  externalFollowedTagIds,
  externalPendingTagIds,
  onExternalToggleTag,
}: EventCalendarProps) {
  const initialParams = useSearchParams();
  const [localRegisteredEventIds, setLocalRegisteredEventIds] = useState(
    () => new Set(initialRegisteredEventIds),
  );
  const registeredEventIds = externalRegisteredEventIds ?? localRegisteredEventIds;
  const [registeredOnly, setRegisteredOnly] = useState(false);
  const localTags = useTagSubscriptions(initialFollowedTagIds, isAuthenticated);
  const followedTagIds = externalFollowedTagIds ?? localTags.followedTagIds;
  const pendingTagIds = externalPendingTagIds ?? localTags.pendingTagIds;
  const toggleTagFollow = onExternalToggleTag ?? localTags.toggleTagFollow;
  const { toast, dismissToast } = localTags;
  const [cancellingEventId, setCancellingEventId] = useState<string | null>(
    null,
  );
  const [registrationError, setRegistrationError] = useState("");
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
  const value = params.get(embedded ? "scale" : "view");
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
  const query = externalQuery ?? params.get("q") ?? "";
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
    if (embedded) {
      next.set("view", "calendar");
      next.set("scale", changes.view ?? view);
    } else {
      next.set("view", changes.view ?? view);
    }
    next.set("date", changes.date ?? anchor);
    if (changes.q !== undefined) {
      if (changes.q) next.set("q", changes.q);
      else next.delete("q");
    }
    if (changes.tags) {
      next.delete("tag");
      changes.tags.forEach((tag) => next.append("tag", tag));
    }
    const url = (embedded ? "/events?" : "/calendar?") + next;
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

  function markRegistered(eventId: string) {
    if (onRegisteredEvent) {
      onRegisteredEvent(eventId);
    } else {
      setLocalRegisteredEventIds((prev) => new Set(prev).add(eventId));
    }
  }

  function markUnregistered(eventId: string) {
    if (onUnregisteredEvent) {
      onUnregisteredEvent(eventId);
    } else {
      setLocalRegisteredEventIds((prev) => {
        const next = new Set(prev);
        next.delete(eventId);
        return next;
      });
    }
  }

  async function handleUnregister(eventId: string) {
    if (cancellingEventId) return;
    setCancellingEventId(eventId);
    setRegistrationError("");
    try {
      const res = await fetch(
        `/api/events/register?eventId=${encodeURIComponent(eventId)}`,
        { method: "DELETE" },
      );
      if (!res.ok) throw new Error("Cancellation request failed");
      markUnregistered(eventId);
    } catch {
      setRegistrationError("We couldn’t confirm the cancellation. Try again.");
    } finally {
      setCancellingEventId(null);
    }
  }
  const keyword = query.trim().toLocaleLowerCase();
  const visible = events.filter((event) => {
    if (registeredOnly && isAuthenticated && !registeredEventIds.has(event.id)) {
      return false;
    }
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
  const calendarBody = (
    <>
      <div className={styles.toolbar}>
        <div className={styles.controls}>
          {embedded ? <h2>{title}</h2> : <h1>{title}</h1>}
          <button
            type="button"
            aria-label={`Previous ${view}`}
            onClick={() => update({ date: moveDate(anchor, view, -1) })}
          >
            ‹
          </button>
          <button type="button" onClick={() => update({ date: today })}>
            Today
          </button>
          <button
            type="button"
            aria-label={`Next ${view}`}
            onClick={() => update({ date: moveDate(anchor, view, 1) })}
          >
            ›
          </button>
        </div>
        <div className={styles.segmented} role="group" aria-label="Calendar period">
          {(["month", "week", "day"] as const).map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={view === option}
              onClick={() => update({ view: option })}
            >
              {option}
            </button>
          ))}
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
            <b className={styles.warning}>!</b> Overlaps
          </span>
        </div>
        {isAuthenticated && (
          <label className={styles.registered}>
            <input
              type="checkbox"
              role="switch"
              checked={registeredOnly}
              onChange={(event) =>
                setRegisteredOnly(event.currentTarget.checked)
              }
            />{" "}
            My registered events only
          </label>
        )}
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
            type="button"
            className={styles.filterButton}
            aria-label={"Remove " + slug}
            onClick={() => toggle(slug)}
          >
            {taxonomy.tags.find((tag) => tag.slug === slug)?.name ?? slug} ×
          </button>
        ))}
        {selected.length > 0 && (
          <ClearFiltersButton onClick={() => update({ tags: [] })} />
        )}
        {query && (
          <button
            type="button"
            className={styles.filterButton}
            onClick={() => {
              onClearQuery?.();
              update({ q: "" });
            }}
          >
            Clear search
          </button>
        )}
        {!loaded && <span role="status">Loading events…</span>}
      </div>
      {loaded && result.failed ? (
        <div className={styles.notice} role="alert">
          Unable to load the event calendar.{" "}
          <button type="button" onClick={() => retry((n) => n + 1)}>
            Retry
          </button>
        </div>
      ) : (
        loaded && !visible.length && <p className={styles.notice}>{empty}</p>
      )}
      {registrationError && <p className={styles.notice} role="alert">{registrationError}</p>}
      <CalendarGrid
        key={[key, query, registeredOnly ? "reg" : "all", ...selected].join(
          "|",
        )}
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
          onRegistered={() => markRegistered(activeModalEvent.id)}
          onUnregistered={() => markUnregistered(activeModalEvent.id)}
        />
      )}
    </>
  );

  if (embedded) {
    return <div className={styles.embeddedRoot}>{calendarBody}</div>;
  }

  return (
    <div className={styles.page}>
      <TopNavbar
        role={role}
        calendar
        searchValue={query}
        onSearchChange={(q) => update({ q }, true)}
      />
      <main id="main-content" tabIndex={-1} className={styles.main}>{calendarBody}</main>
      <SiteFooter />
      <SubscriptionToast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

"use client";

import { useState } from "react";
import Link from "next/link";
import { useEventFilters } from "@/hooks/useEventFilters";
import { useEvents } from "@/hooks/useEvents";
import { useTagSubscriptions } from "@/hooks/useTagSubscriptions";
import type { EventSortOption } from "@/lib/events/types";
import type { AppRole } from "@/lib/rbac";
import SiteFooter from "../shared/SiteFooter";
import TopNavbar from "../shared/TopNavbar";
import { SubscriptionToast } from "../subscriptions/SubscriptionToast";
import EventCard from "./EventCard";
import EventFilters, { type DateWindow, type EventPeriod } from "./EventFilters";
import styles from "./EventGrid.module.css";

type EventGridProps = {
  role?: AppRole;
  initialSearch?: string;
  initialClub?: string;
  initialTag?: string;
  isAuthenticated?: boolean;
  hasGoogleCalendarLinked?: boolean;
  initialRegisteredEventIds?: string[];
  initialFollowedTagIds?: string[];
};

const PAGE_SIZE = 6;
const SKELETON_COUNT = 6;

export default function EventGrid({
  role = "guest",
  initialSearch = "",
  initialClub = "all",
  initialTag = "all",
  isAuthenticated = false,
  hasGoogleCalendarLinked = false,
  initialRegisteredEventIds = [],
  initialFollowedTagIds = [],
}: EventGridProps) {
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
  const [search, setSearch] = useState(initialSearch);
  const [period, setPeriod] = useState<EventPeriod>("upcoming");
  const [tag, setTag] = useState(initialTag || "all");
  const [dateWindow, setDateWindow] = useState<DateWindow>("all");
  const [club, setClub] = useState(initialClub || "all");
  const [drlOnly, setDrlOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState<EventSortOption>("soonest");
  const [page, setPage] = useState(1);

  const {
    tags,
    clubs,
    isLoading: isLoadingFilterOptions,
  } = useEventFilters();

  const { events, meta, isLoading, error, refetch } = useEvents({
    keyword: search,
    lifecycle: period,
    tag,
    club,
    drlOnly,
    dateWindow,
    sort: sortOrder,
    page,
    limit: PAGE_SIZE,
  });

  const pageCount = Math.max(1, meta.totalPages);
  const currentPage = Math.min(meta.page || page, pageCount);

  const clearFilters = () => {
    setSearch("");
    setPeriod("upcoming");
    setTag("all");
    setDateWindow("all");
    setClub("all");
    setDrlOnly(false);
    setSortOrder("soonest");
    setPage(1);
  };

  const changePeriod = (value: EventPeriod) => {
    setPeriod(value);
    setPage(1);
  };

  return (
    <div className={styles.page}>
      <TopNavbar
        role={role}
        searchValue={search}
        onSearchChange={(value) => {
          setSearch(value);
          setPage(1);
        }}
      />

      <main className={styles.main}>
        <div className={styles.toolbar}>
          <div className={styles.headingGroup}>
            <h1>Discover events</h1>
            <p>Every club event, seminar and workshop at HCMUS in one feed.</p>
          </div>

          <div className={styles.toolbarControls}>
            <div className={styles.viewSwitch} aria-label="Event view">
              <span className={styles.viewActive} aria-current="page">
                Grid
              </span>
              <Link className={styles.viewLink} href="/calendar">
                Calendar
              </Link>
            </div>
            <label className={styles.sortControl}>
              <span>Sort</span>
              <select
                value={sortOrder}
                onChange={(event) => {
                  setSortOrder(event.currentTarget.value as EventSortOption);
                  setPage(1);
                }}
                aria-label="Sort events"
              >
                <option value="soonest">Soonest</option>
                <option value="latest">Latest</option>
                <option value="title">Title</option>
              </select>
            </label>
          </div>
        </div>

        <EventFilters
          tags={tags}
          clubs={clubs}
          tag={tag}
          dateWindow={dateWindow}
          period={period}
          club={club}
          drlOnly={drlOnly}
          isLoadingOptions={isLoadingFilterOptions}
          onTagChange={(value) => {
            setTag(value);
            setPage(1);
          }}
          onDateWindowChange={(value) => {
            setDateWindow(value);
            setPage(1);
          }}
          onPeriodChange={changePeriod}
          onClubChange={(value) => {
            setClub(value);
            setPage(1);
          }}
          onDrlChange={() => {
            setDrlOnly((current) => !current);
            setPage(1);
          }}
          onClear={clearFilters}
        />

        <div
          className={styles.statusTabs}
          role="tablist"
          aria-label="Event time period"
        >
          <button
            className={
              period === "upcoming" ? styles.statusTabActive : styles.statusTab
            }
            type="button"
            role="tab"
            aria-selected={period === "upcoming"}
            onClick={() => changePeriod("upcoming")}
          >
            Upcoming
          </button>
          <button
            className={
              period === "happening_now"
                ? styles.statusTabActive
                : styles.statusTab
            }
            type="button"
            role="tab"
            aria-selected={period === "happening_now"}
            onClick={() => changePeriod("happening_now")}
          >
            <span className={styles.liveDot} aria-hidden="true" />
            Happening Now
          </button>
          <button
            className={
              period === "archived" ? styles.statusTabActive : styles.statusTab
            }
            type="button"
            role="tab"
            aria-selected={period === "archived"}
            onClick={() => changePeriod("archived")}
          >
            Past
          </button>
          <span className={styles.resultCount} aria-live="polite">
            {isLoading
              ? "Loading events..."
              : `${meta.total} ${meta.total === 1 ? "event" : "events"}`}
          </span>
        </div>

        {isLoading ? (
          <div
            className={styles.eventGrid}
            aria-busy="true"
            aria-label="Loading events"
          >
            {Array.from({ length: SKELETON_COUNT }, (_, idx) => (
              <div className={styles.skeletonCard} key={idx} aria-hidden="true">
                <div className={styles.skeletonBanner} />
                <div className={styles.skeletonBody}>
                  <div className={styles.skeletonRow}>
                    <span className={styles.skeletonPill} />
                    <span className={styles.skeletonPill} />
                  </div>
                  <div className={styles.skeletonTitle} />
                  <div className={styles.skeletonLine} />
                  <div className={styles.skeletonLineShort} />
                </div>
              </div>
            ))}
          </div>
        ) : error ? (
          <section className={styles.errorState} role="alert">
            <span className={styles.errorMark} aria-hidden="true">
              !
            </span>
            <h2>Unable to load events</h2>
            <p>{error}</p>
            <button type="button" onClick={refetch}>
              Try again
            </button>
          </section>
        ) : events.length > 0 ? (
          <div className={styles.eventGrid}>
            {events.map((event) => (
              <EventCard
                event={event}
                key={event.id}
                isAuthenticated={isAuthenticated}
                hasGoogleCalendarLinked={hasGoogleCalendarLinked}
                initialIsRegistered={registeredEventIds.has(event.id)}
                followedTagIds={followedTagIds}
                pendingTagIds={pendingTagIds}
                onToggleTag={toggleTagFollow}
                onRegistered={(eventId) =>
                  setRegisteredEventIds((prev) => new Set(prev).add(eventId))
                }
                onUnregistered={(eventId) =>
                  setRegisteredEventIds((prev) => {
                    const next = new Set(prev);
                    next.delete(eventId);
                    return next;
                  })
                }
              />
            ))}
          </div>
        ) : (
          <section className={styles.emptyState} aria-live="polite">
            <span className={styles.emptyMark} aria-hidden="true" />
            <h2>No events found</h2>
            <p>Try removing a filter or switching time periods to see more events.</p>
            <button type="button" onClick={clearFilters}>
              Clear filters
            </button>
          </section>
        )}

        {!isLoading && !error && meta.total > PAGE_SIZE && (
          <nav className={styles.pagination} aria-label="Event pages">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage === 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              ‹
            </button>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map(
              (pageNumber) => (
                <button
                  className={
                    pageNumber === currentPage ? styles.pageActive : ""
                  }
                  type="button"
                  aria-current={pageNumber === currentPage ? "page" : undefined}
                  key={pageNumber}
                  onClick={() => setPage(pageNumber)}
                >
                  {pageNumber}
                </button>
              ),
            )}
            <button
              type="button"
              aria-label="Next page"
              disabled={currentPage === pageCount}
              onClick={() =>
                setPage((value) => Math.min(pageCount, value + 1))
              }
            >
              ›
            </button>
          </nav>
        )}
      </main>

      <SiteFooter />
      <SubscriptionToast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

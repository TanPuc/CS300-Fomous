"use client";

import { useMemo, useState } from "react";
import { demoEvents, type DemoEvent } from "@/lib/demo-events";
import SiteFooter from "../shared/SiteFooter";
import TopNavbar from "../shared/TopNavbar";
import EventCard from "./EventCard";
import EventFilters, { type DateWindow, type EventPeriod } from "./EventFilters";
import styles from "./EventGrid.module.css";

type EventGridProps = {
  initialSearch?: string;
};

type SortOrder = "soonest" | "latest" | "title";

const pageSize = 6;

export default function EventGrid({ initialSearch = "" }: EventGridProps) {
  const [search, setSearch] = useState(initialSearch);
  const [period, setPeriod] = useState<EventPeriod>("upcoming");
  const [tag, setTag] = useState("all");
  const [dateWindow, setDateWindow] = useState<DateWindow>("all");
  const [club, setClub] = useState("all");
  const [drlOnly, setDrlOnly] = useState(false);
  const [sortOrder, setSortOrder] = useState<SortOrder>("soonest");
  const [page, setPage] = useState(1);

  const tags = useMemo(
    () => Array.from(new Set(demoEvents.flatMap((event) => event.tags.filter((item) => item !== "DRL")))).sort(),
    [],
  );
  const clubs = useMemo(
    () => Array.from(new Set(demoEvents.map((event) => event.club))).sort(),
    [],
  );

  const filteredEvents = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const days = dateWindow === "week" ? 7 : dateWindow === "month" ? 30 : null;

    const matches = demoEvents.filter((event) => {
      if (period !== "all" && event.status !== period) return false;
      if (tag !== "all" && !event.tags.includes(tag)) return false;
      if (club !== "all" && event.club !== club) return false;
      if (drlOnly && !event.drl) return false;

      if (days !== null) {
        const eventDate = new Date(event.dateISO + "T00:00:00");
        const daysFromToday = Math.ceil((eventDate.getTime() - today.getTime()) / 86_400_000);
        if (daysFromToday < 0 || daysFromToday > days) return false;
      }

      if (normalizedSearch) {
        const searchable = [
          event.title,
          event.category,
          event.club,
          event.format,
          event.location,
          ...event.tags,
        ].join(" ").toLocaleLowerCase();
        if (!searchable.includes(normalizedSearch)) return false;
      }

      return true;
    });

    return matches.sort((a, b) => {
      if (sortOrder === "latest") return b.dateISO.localeCompare(a.dateISO);
      if (sortOrder === "title") return a.title.localeCompare(b.title);
      return a.dateISO.localeCompare(b.dateISO);
    });
  }, [club, dateWindow, drlOnly, period, search, sortOrder, tag]);

  const pageCount = Math.max(1, Math.ceil(filteredEvents.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageEvents = filteredEvents.slice((currentPage - 1) * pageSize, currentPage * pageSize);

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
            <p className={styles.previewNote}>
              Preview data · These listings are examples while live event information is being connected.
            </p>
          </div>

          <div className={styles.toolbarControls}>
            <div className={styles.viewSwitch} aria-label="Event view">
              <span className={styles.viewActive} aria-current="page">Grid</span>
              <span
                className={styles.viewUnavailable}
                aria-disabled="true"
                title="Calendar view is coming later."
              >
                Calendar
              </span>
            </div>
            <label className={styles.sortControl}>
              <span>Sort</span>
              <select
                value={sortOrder}
                onChange={(event) => {
                  setSortOrder(event.currentTarget.value as SortOrder);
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
          onTagChange={(value) => { setTag(value); setPage(1); }}
          onDateWindowChange={(value) => { setDateWindow(value); setPage(1); }}
          onPeriodChange={changePeriod}
          onClubChange={(value) => { setClub(value); setPage(1); }}
          onDrlChange={() => { setDrlOnly((current) => !current); setPage(1); }}
          onClear={clearFilters}
        />

        <div className={styles.statusTabs} role="tablist" aria-label="Event time period">
          <button
            className={period === "upcoming" ? styles.statusTabActive : styles.statusTab}
            type="button"
            role="tab"
            aria-selected={period === "upcoming"}
            onClick={() => changePeriod("upcoming")}
          >
            Upcoming
          </button>
          <button
            className={period === "happening" ? styles.statusTabActive : styles.statusTab}
            type="button"
            role="tab"
            aria-selected={period === "happening"}
            onClick={() => changePeriod("happening")}
          >
            <span className={styles.liveDot} aria-hidden="true" />
            Happening Now
          </button>
          <button
            className={period === "past" ? styles.statusTabActive : styles.statusTab}
            type="button"
            role="tab"
            aria-selected={period === "past"}
            onClick={() => changePeriod("past")}
          >
            Past
          </button>
          <span className={styles.resultCount} aria-live="polite">
            {filteredEvents.length} events
          </span>
        </div>

        {pageEvents.length > 0 ? (
          <div className={styles.eventGrid}>
            {pageEvents.map((event: DemoEvent) => (
              <EventCard event={event} key={event.slug} />
            ))}
          </div>
        ) : (
          <section className={styles.emptyState} aria-live="polite">
            <span className={styles.emptyMark} aria-hidden="true" />
            <h2>No events found</h2>
            <p>Try removing a filter to see more events.</p>
            <button type="button" onClick={clearFilters}>Clear filters</button>
          </section>
        )}

        {filteredEvents.length > pageSize && (
          <nav className={styles.pagination} aria-label="Event pages">
            <button
              type="button"
              aria-label="Previous page"
              disabled={currentPage === 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              ‹
            </button>
            {Array.from({ length: pageCount }, (_, index) => index + 1).map((pageNumber) => (
              <button
                className={pageNumber === currentPage ? styles.pageActive : ""}
                type="button"
                aria-current={pageNumber === currentPage ? "page" : undefined}
                key={pageNumber}
                onClick={() => setPage(pageNumber)}
              >
                {pageNumber}
              </button>
            ))}
            <button
              type="button"
              aria-label="Next page"
              disabled={currentPage === pageCount}
              onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
            >
              ›
            </button>
          </nav>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}

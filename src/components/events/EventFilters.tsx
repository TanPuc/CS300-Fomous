"use client";

import styles from "./EventFilters.module.css";

export type EventPeriod = "all" | "upcoming" | "happening" | "past";
export type DateWindow = "all" | "week" | "month";

type EventFiltersProps = {
  tags: string[];
  clubs: string[];
  tag: string;
  dateWindow: DateWindow;
  period: EventPeriod;
  club: string;
  drlOnly: boolean;
  onTagChange: (value: string) => void;
  onDateWindowChange: (value: DateWindow) => void;
  onPeriodChange: (value: EventPeriod) => void;
  onClubChange: (value: string) => void;
  onDrlChange: () => void;
  onClear: () => void;
};

export default function EventFilters({
  tags,
  clubs,
  tag,
  dateWindow,
  period,
  club,
  drlOnly,
  onTagChange,
  onDateWindowChange,
  onPeriodChange,
  onClubChange,
  onDrlChange,
  onClear,
}: EventFiltersProps) {
  return (
    <section className={styles.filterBar} aria-label="Filter events">
      <label className={styles.selectWrap}>
        <span className={styles.srOnly}>Filter by tag</span>
        <select value={tag} onChange={(event) => onTagChange(event.currentTarget.value)}>
          <option value="all">Tags</option>
          {tags.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>

      <label className={styles.selectWrap}>
        <span className={styles.srOnly}>Filter by date range</span>
        <select
          value={dateWindow}
          onChange={(event) => onDateWindowChange(event.currentTarget.value as DateWindow)}
        >
          <option value="all">Date range</option>
          <option value="week">Next 7 days</option>
          <option value="month">Next 30 days</option>
        </select>
      </label>

      <label className={styles.selectWrap}>
        <span className={styles.srOnly}>Filter by status</span>
        <select
          value={period}
          onChange={(event) => onPeriodChange(event.currentTarget.value as EventPeriod)}
        >
          <option value="all">Status</option>
          <option value="upcoming">Upcoming</option>
          <option value="happening">Happening now</option>
          <option value="past">Past</option>
        </select>
      </label>

      <label className={styles.selectWrap}>
        <span className={styles.srOnly}>Filter by club</span>
        <select value={club} onChange={(event) => onClubChange(event.currentTarget.value)}>
          <option value="all">Club</option>
          {clubs.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </label>

      <button
        className={drlOnly ? styles.drlToggleActive : styles.drlToggle}
        type="button"
        role="switch"
        aria-checked={drlOnly}
        onClick={onDrlChange}
      >
        <span className={styles.switchTrack} aria-hidden="true">
          <span />
        </span>
        DRL only
      </button>

      <button className={styles.clearButton} type="button" onClick={onClear}>
        Clear filters
      </button>
    </section>
  );
}

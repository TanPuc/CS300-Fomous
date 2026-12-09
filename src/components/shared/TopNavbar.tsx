"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import styles from "./TopNavbar.module.css";
import FomousWordmark from "./FomousWordmark";

type TopNavbarProps = {
  searchValue?: string;
  onSearchChange?: (value: string) => void;
};

export default function TopNavbar({
  searchValue,
  onSearchChange,
}: TopNavbarProps) {
  const pathname = usePathname();
  const [localSearch, setLocalSearch] = useState(searchValue ?? "");
  const value = onSearchChange ? searchValue ?? "" : localSearch;

  const isFeed = pathname === "/events" || pathname.startsWith("/events/");
  const isMyEvents = pathname === "/dashboard";

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <nav className={styles.navigation} aria-label="Main navigation">
          <Link className={styles.brand} href="/events" aria-label="Fomous event feed">
            <FomousWordmark />
          </Link>
          <Link
            className={isFeed ? styles.currentLink : styles.link}
            href="/events"
            aria-current={isFeed ? "page" : undefined}
          >
            Feed
          </Link>
          <span
            className={styles.unavailableLink}
            aria-disabled="true"
            title="Calendar view is coming later."
          >
            Calendar
          </span>
          <Link
            className={isMyEvents ? styles.currentLink : styles.link}
            href="/dashboard"
            aria-current={isMyEvents ? "page" : undefined}
          >
            My Events
          </Link>
        </nav>

        <div className={styles.actions}>
          <form className={styles.search} action="/events" method="get" role="search">
            <span className={styles.searchIcon} aria-hidden="true" />
            <input
              type="search"
              name="q"
              aria-label="Search events, clubs, and tags"
              placeholder="Search events, clubs, tags"
              value={value}
              onChange={(event) => {
                const nextValue = event.currentTarget.value;
                setLocalSearch(nextValue);
                onSearchChange?.(nextValue);
              }}
            />
          </form>
          <button
            className={styles.notification}
            type="button"
            aria-label="Notifications are not available yet"
            disabled
          >
            <span className={styles.notificationIcon} aria-hidden="true" />
            <span className={styles.notificationDot} aria-hidden="true" />
          </button>
          <Link className={styles.avatar} href="/" aria-label="Sign in or view your account" />
        </div>
      </div>
    </header>
  );
}

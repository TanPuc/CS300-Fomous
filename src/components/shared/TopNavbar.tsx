"use client";

import Link from "next/link";
import { useState } from "react";
import styles from "./TopNavbar.module.css";
import FomousWordmark from "./FomousWordmark";

type TopNavbarProps = {
  calendar?: boolean;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
};

export default function TopNavbar({
  calendar = false,
  searchValue,
  onSearchChange,
}: TopNavbarProps) {
  const [localSearch, setLocalSearch] = useState(searchValue ?? "");
  const value = onSearchChange ? searchValue ?? "" : localSearch;

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <nav className={styles.navigation} aria-label="Main navigation">
          <Link className={styles.brand} href="/events" aria-label="Fomous event feed">
            <FomousWordmark />
          </Link>
          <Link className={calendar ? styles.navLink : styles.currentLink} href="/events" aria-current={calendar ? undefined : "page"}>
            Feed
          </Link>
          <Link className={calendar ? styles.currentLink : styles.navLink} href="/calendar" aria-current={calendar ? "page" : undefined}>
            Calendar
          </Link>
          <span
            className={styles.unavailableLink}
            aria-disabled="true"
            title="My Events will be available later."
          >
            My Events
          </span>
        </nav>

        <div className={styles.actions}>
          <form className={styles.search} action={calendar ? "/calendar" : "/events"} method="get" role="search"
            onSubmit={calendar ? (event) => event.preventDefault() : undefined}>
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

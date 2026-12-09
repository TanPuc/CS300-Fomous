"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { PROFILE_AVATAR_UPDATED } from "@/lib/profile";
import styles from "./TopNavbar.module.css";
import FomousWordmark from "./FomousWordmark";

type TopNavbarProps = {
  calendar?: boolean;
  profile?: boolean;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
};

export default function TopNavbar({
  calendar = false,
  profile = false,
  searchValue,
  onSearchChange,
}: TopNavbarProps) {
  const [localSearch, setLocalSearch] = useState(searchValue ?? "");
  const [avatarRevision, setAvatarRevision] = useState(0);
  const [failedAvatar, setFailedAvatar] = useState<number>();
  const value = onSearchChange ? searchValue ?? "" : localSearch;

  useEffect(() => {
    const refreshAvatar = () => setAvatarRevision((revision) => revision + 1);
    window.addEventListener(PROFILE_AVATAR_UPDATED, refreshAvatar);
    return () => window.removeEventListener(PROFILE_AVATAR_UPDATED, refreshAvatar);
  }, []);

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <nav className={styles.navigation} aria-label="Main navigation">
          <Link className={styles.brand} href="/events" aria-label="Fomous event feed">
            <FomousWordmark />
          </Link>
          <Link className={calendar ? styles.navLink : styles.currentLink} href="/events" aria-current={calendar || profile ? undefined : "page"}>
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
          <Link
            className={styles.avatar}
            href="/profile"
            prefetch={false}
            aria-current={profile ? "page" : undefined}
            aria-label="Profile and account settings"
          >
            {failedAvatar !== avatarRevision && (
              <Image
                key={avatarRevision}
                src={`/api/profile/avatar?fallback=1&v=${avatarRevision}`}
                alt=""
                width={40}
                height={40}
                unoptimized
                onError={() => setFailedAvatar(avatarRevision)}
              />
            )}
          </Link>
        </div>
      </div>
    </header>
  );
}

"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { PROFILE_AVATAR_UPDATED } from "@/lib/profile";
import { getNavigation, ROLE_LABELS, type AppRole } from "@/lib/rbac";
import styles from "./TopNavbar.module.css";
import FomousWordmark from "./FomousWordmark";

type TopNavbarProps = {
  calendar?: boolean;
  profile?: boolean;
  role?: AppRole;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
};

export default function TopNavbar({
  calendar = false,
  profile = false,
  role = "guest",
  searchValue,
  onSearchChange,
}: TopNavbarProps) {
  const pathname = usePathname();
  const [localSearch, setLocalSearch] = useState(searchValue ?? "");
  const [avatarRevision, setAvatarRevision] = useState(0);
  const [failedAvatar, setFailedAvatar] = useState<number>();
  const value = onSearchChange ? (searchValue ?? "") : localSearch;

  const currentPath = calendar
    ? "/calendar"
    : profile
      ? "/profile"
      : (pathname ?? "");
  const { links, showProfile } = getNavigation(role);

  useEffect(() => {
    const refreshAvatar = () => setAvatarRevision((revision) => revision + 1);
    window.addEventListener(PROFILE_AVATAR_UPDATED, refreshAvatar);
    return () =>
      window.removeEventListener(PROFILE_AVATAR_UPDATED, refreshAvatar);
  }, []);

  return (
    <header className={styles.header}>
      <div className={styles.inner}>
        <nav className={styles.navigation} aria-label="Main navigation">
          <Link
            className={styles.brand}
            href="/events"
            aria-label="Fomous event feed"
          >
            <FomousWordmark />
          </Link>
          {links.map(({ href, label }) => {
            const active =
              currentPath === href || currentPath.startsWith(href + "/");
            return (
              <Link
                key={href}
                className={active ? styles.currentLink : styles.link}
                href={href}
                prefetch={
                  href === "/events" || href === "/calendar" ? undefined : false
                }
                aria-current={
                  active
                    ? currentPath === href
                      ? "page"
                      : "location"
                    : undefined
                }
              >
                {label}
              </Link>
            );
          })}
        </nav>

        <div className={styles.actions}>
          <form
            className={styles.search}
            action={calendar ? "/calendar" : "/events"}
            method="get"
            role="search"
            onSubmit={calendar ? (event) => event.preventDefault() : undefined}
          >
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
          {showProfile && (
            <button
              className={styles.notification}
              type="button"
              aria-label="Notifications are not available yet"
              disabled
            >
              <span className={styles.notificationIcon} aria-hidden="true" />
              <span className={styles.notificationDot} aria-hidden="true" />
            </button>
          )}
          {showProfile ? (
            <>
              <span className={styles.roleBadge}>{ROLE_LABELS[role]}</span>
              <Link
                className={styles.avatar}
                href="/profile"
                prefetch={false}
                aria-current={currentPath === "/profile" ? "page" : undefined}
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
            </>
          ) : (
            <Link className={styles.signIn} href="/">
              Sign in
            </Link>
          )}
        </div>
      </div>
    </header>
  );
}

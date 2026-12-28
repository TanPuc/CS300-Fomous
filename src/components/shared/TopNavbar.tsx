"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { PROFILE_AVATAR_UPDATED } from "@/lib/profile";
import { getNavigation, ROLE_LABELS, type AppRole } from "@/lib/rbac";
import styles from "./TopNavbar.module.css";
import FomousWordmark from "./FomousWordmark";
import NotificationBell from "./NotificationBell";

type TopNavbarProps = {
  calendar?: boolean;
  profile?: boolean;
  role?: AppRole;
  searchValue?: string;
  onSearchChange?: (value: string) => void;
};

type ProfileSummary = {
  id: string;
  fullName: string;
  email: string;
  role: AppRole;
  studentId: string | null;
  faculty: string | null;
  hasAvatar: boolean;
};

function getRolePillClass(role: AppRole) {
  if (role === "platform_admin") return styles.roleAdmin;
  if (role === "club_organizer") return styles.roleOrganizer;
  return styles.roleStudent;
}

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
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileSummary, setProfileSummary] = useState<ProfileSummary | null>(
    null,
  );
  const profileWrapRef = useRef<HTMLDivElement>(null);
  const profileButtonRef = useRef<HTMLButtonElement>(null);
  const profileId = useId();
  const summaryRequestedRef = useRef(false);
  const value = onSearchChange ? (searchValue ?? "") : localSearch;

  const currentPath = calendar
    ? "/events"
    : profile
      ? "/profile"
      : (pathname ?? "");
  const { links, showProfile } = getNavigation(role);

  useEffect(() => {
    const refreshAvatar = () => {
      setAvatarRevision((revision) => revision + 1);
      summaryRequestedRef.current = false;
    };
    window.addEventListener(PROFILE_AVATAR_UPDATED, refreshAvatar);
    return () => {
      window.removeEventListener(PROFILE_AVATAR_UPDATED, refreshAvatar);
    };
  }, []);

  useEffect(() => {
    if (!profileOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !profileWrapRef.current?.contains(event.target)
      ) {
        setProfileOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setProfileOpen(false);
        if (profileWrapRef.current?.contains(document.activeElement)) {
          profileButtonRef.current?.focus();
        }
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [profileOpen]);

  function openProfileCard() {
    setProfileOpen(true);
    if (!summaryRequestedRef.current) {
      summaryRequestedRef.current = true;
      fetch("/api/profile/me", { cache: "no-store" })
        .then(async (res) => {
          if (!res.ok) return null;
          const json = (await res.json()) as { data?: ProfileSummary };
          return json.data ?? null;
        })
        .then((data) => {
          if (data) setProfileSummary(data);
          else summaryRequestedRef.current = false;
        })
        .catch(() => {
          summaryRequestedRef.current = false;
        });
    }
  }

  const displayRole = profileSummary?.role ?? role;
  const displayName =
    profileSummary?.fullName?.trim() || ROLE_LABELS[displayRole];
  const initials = displayName
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0]?.toUpperCase() ?? "")
    .join("");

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
                prefetch={false}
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
            action="/events"
            method="get"
            role="search"
            onSubmit={
              onSearchChange ? (event) => event.preventDefault() : undefined
            }
          >
            {onSearchChange ? (
              <span className={styles.searchIcon} aria-hidden="true" />
            ) : (
              <button className={styles.searchSubmit} type="submit" aria-label="Search the event feed">
                <span className={styles.searchIcon} aria-hidden="true" />
              </button>
            )}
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
          {showProfile && <NotificationBell />}
          {showProfile ? (
            <div
              ref={profileWrapRef}
              className={styles.profileWrap}
              onBlur={(event) => {
                if (
                  !event.currentTarget.contains(
                    event.relatedTarget as Node | null,
                  )
                ) {
                  setProfileOpen(false);
                }
              }}
            >
              <Link
                className={styles.avatar}
                href="/profile"
                prefetch={false}
                aria-current={currentPath === "/profile" ? "page" : undefined}
                aria-label="Profile and account settings"
              >
                {failedAvatar !== avatarRevision ? (
                  <Image
                    key={avatarRevision}
                    src={`/api/profile/avatar?fallback=1&v=${avatarRevision}`}
                    alt=""
                    width={40}
                    height={40}
                    unoptimized
                    onError={() => setFailedAvatar(avatarRevision)}
                  />
                ) : <span aria-hidden="true">{initials || "U"}</span>}
              </Link>
              <button
                ref={profileButtonRef}
                className={styles.profileToggle}
                type="button"
                aria-label="Account options"
                aria-expanded={profileOpen}
                aria-controls={profileOpen ? profileId : undefined}
                onClick={() => profileOpen ? setProfileOpen(false) : openProfileCard()}
              >
                <span aria-hidden="true" />
              </button>

              {profileOpen && (
                <div
                  className={styles.profilePopover}
                  id={profileId}
                >
                  <div className={styles.profileHead}>
                    <div className={styles.profileAvatarLg}>
                      {failedAvatar !== avatarRevision ? (
                        <Image
                          key={`pop-${avatarRevision}`}
                          src={`/api/profile/avatar?fallback=1&v=${avatarRevision}`}
                          alt=""
                          width={44}
                          height={44}
                          unoptimized
                        />
                      ) : (
                        <span>{initials || "U"}</span>
                      )}
                    </div>
                    <div className={styles.profileIdentity}>
                      <p className={styles.profileName}>{displayName}</p>
                      <span
                        className={`${styles.profileRolePill} ${getRolePillClass(displayRole)}`}
                      >
                        {ROLE_LABELS[displayRole]}
                      </span>
                    </div>
                  </div>

                  {profileSummary && (
                    <div className={styles.profileDetails}>
                      <p
                        className={styles.profileDetailRow}
                        title={profileSummary.email}
                      >
                        {profileSummary.email}
                      </p>
                      {profileSummary.studentId && (
                        <p className={styles.profileDetailRow}>
                          <span className={styles.profileDetailLabel}>
                            Student ID:{" "}
                          </span>
                          {profileSummary.studentId}
                        </p>
                      )}
                      {profileSummary.faculty && (
                        <p
                          className={styles.profileDetailRow}
                          title={profileSummary.faculty}
                        >
                          <span className={styles.profileDetailLabel}>
                            Faculty:{" "}
                          </span>
                          {profileSummary.faculty}
                        </p>
                      )}
                    </div>
                  )}

                  <div className={styles.profileLinks}>
                    <Link
                      href="/profile"
                      prefetch={false}
                      className={styles.profileMenuLink}
                      onClick={() => setProfileOpen(false)}
                    >
                      Account Settings
                    </Link>
                    <Link
                      href="/profile?tab=my-events"
                      prefetch={false}
                      className={styles.profileMenuLink}
                      onClick={() => setProfileOpen(false)}
                    >
                      My Events
                    </Link>
                  </div>

                  <div className={styles.profileFooter}>
                    <a className={styles.profileSignOut} href="/auth/logout">
                      Sign out
                    </a>
                  </div>
                </div>
              )}
            </div>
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

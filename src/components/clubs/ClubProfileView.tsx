"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTagSubscriptions } from "@/hooks/useTagSubscriptions";
import {
  buildGuestLoginRedirect,
  subscribeClub,
  unsubscribeClub,
  updateClubSubscription,
} from "@/lib/api/subscriptions";
import { getClubInitials } from "@/lib/events/format";
import type { AppRole } from "@/lib/rbac";
import type { ClubProfilePageData } from "@/types/subscription";
import EventCard from "../events/EventCard";
import SiteFooter from "../shared/SiteFooter";
import TopNavbar from "../shared/TopNavbar";
import { CheckIcon, ExternalLinkIcon, PlusIcon } from "../subscriptions/Icons";
import { SubscriptionToast } from "../subscriptions/SubscriptionToast";
import { UnsubscribeConfirmModal } from "../subscriptions/UnsubscribeConfirmModal";
import styles from "./ClubProfile.module.css";

type ClubEventsTab = "upcoming" | "happening_now" | "past";

interface ClubProfileViewProps {
  role: AppRole;
  isAuthenticated: boolean;
  hasGoogleCalendarLinked: boolean;
  initialRegisteredEventIds: string[];
  initialFollowedTagIds: string[];
  profile: ClubProfilePageData;
}

export default function ClubProfileView({
  role,
  isAuthenticated,
  hasGoogleCalendarLinked,
  initialRegisteredEventIds,
  initialFollowedTagIds,
  profile,
}: ClubProfileViewProps) {
  const [club, setClub] = useState(profile.club);
  const [activeTab, setActiveTab] = useState<ClubEventsTab>(() => {
    if (
      profile.upcomingEvents.length === 0 &&
      profile.happeningNowEvents.length > 0
    ) {
      return "happening_now";
    }
    return "upcoming";
  });
  const [registeredEventIds, setRegisteredEventIds] = useState(
    () => new Set(initialRegisteredEventIds),
  );
  const [isMutatingClub, setIsMutatingClub] = useState(false);
  const [unfollowError, setUnfollowError] = useState("");
  const [isUnsubscribeOpen, setIsUnsubscribeOpen] = useState(false);
  const pendingClubHandledRef = useRef(false);

  const {
    followedTagIds,
    pendingTagIds,
    toast,
    showToast,
    dismissToast,
    toggleTagFollow,
  } = useTagSubscriptions(initialFollowedTagIds, isAuthenticated);

  useEffect(() => {
    if (!isAuthenticated || pendingClubHandledRef.current) return;
    const url = new URL(window.location.href);
    const pendingClub = url.searchParams.get("pendingClub");
    if (!pendingClub) return;

    pendingClubHandledRef.current = true;
    url.searchParams.delete("pendingClub");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);

    void subscribeClub(pendingClub)
      .then((res) => {
        if (res.data.clubId === club.id) {
          setClub((prev) => ({
            ...prev,
            isSubscribed: true,
            notifyEmail: res.data.notifyEmail,
            subscriberCount: res.meta.subscriberCount,
          }));
        }
        showToast("success", `Following ${club.name}.`);
      })
      .catch((err) => {
        showToast(
          "error",
          err instanceof Error ? err.message : "Unable to follow club.",
        );
      });
  }, [club.id, club.name, isAuthenticated, showToast]);

  const handleFollowClick = async () => {
    if (!isAuthenticated) {
      window.location.assign(
        buildGuestLoginRedirect({ pendingClub: club.id }),
      );
      return;
    }

    if (club.isSubscribed) {
      setUnfollowError("");
      setIsUnsubscribeOpen(true);
      return;
    }

    if (isMutatingClub) return;
    setIsMutatingClub(true);
    try {
      const res = await subscribeClub(club.id, true);
      setClub((prev) => ({
        ...prev,
        isSubscribed: true,
        notifyEmail: res.data.notifyEmail,
        subscriberCount: res.meta.subscriberCount,
      }));
      showToast("success", `Following ${club.name}.`);
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Unable to follow club.",
      );
    } finally {
      setIsMutatingClub(false);
    }
  };

  const handleConfirmUnsubscribe = async () => {
    if (isMutatingClub) return;
    setIsMutatingClub(true);
    setUnfollowError("");
    try {
      const res = await unsubscribeClub(club.id);
      setClub((prev) => ({
        ...prev,
        isSubscribed: false,
        notifyEmail: true,
        subscriberCount: res.meta.subscriberCount,
      }));
      setIsUnsubscribeOpen(false);
      showToast("success", `Unfollowed ${club.name}.`);
    } catch (err) {
      setUnfollowError(err instanceof Error ? err.message : "Unable to unfollow club. Try again.");
    } finally {
      setIsMutatingClub(false);
    }
  };

  const handleToggleEmailAlerts = async () => {
    if (!isAuthenticated || !club.isSubscribed || isMutatingClub) return;
    const nextValue = !club.notifyEmail;
    setIsMutatingClub(true);
    setClub((prev) => ({ ...prev, notifyEmail: nextValue }));

    try {
      await updateClubSubscription(club.id, nextValue);
      showToast(
        "success",
        nextValue
          ? `Email alerts enabled for ${club.name}.`
          : `Email alerts paused for ${club.name}.`,
      );
    } catch (err) {
      setClub((prev) => ({ ...prev, notifyEmail: !nextValue }));
      showToast(
        "error",
        err instanceof Error ? err.message : "Unable to update preference.",
      );
    } finally {
      setIsMutatingClub(false);
    }
  };

  const visibleEvents =
    activeTab === "upcoming"
      ? profile.upcomingEvents
      : activeTab === "happening_now"
        ? profile.happeningNowEvents
        : profile.pastEvents;

  const isFacebookSocial = club.socialUrl?.toLowerCase().includes("facebook.com");

  return (
    <div className={styles.page}>
      <TopNavbar role={role} />

      <main id="main-content" tabIndex={-1} className={styles.main}>
        <Link className={styles.backLink} href="/subscriptions">
          ← Back to subscriptions
        </Link>

        <section className={styles.heroCard} aria-labelledby="club-title">
          <div className={styles.banner}>
            <span>{club.name} · HCMUS</span>
          </div>

          <div className={styles.heroBody}>
            <div className={styles.logoWrap}>
              <div className={styles.logoCircle}>
                {club.logoUrl ? (
                  <img
                    src={club.logoUrl}
                    alt={`${club.name} logo`}
                    className={styles.logoImg}
                  />
                ) : (
                  <span>{getClubInitials(club.name)}</span>
                )}
              </div>
            </div>

            <div className={styles.heroInfo}>
              <div className={styles.titleRow}>
                <h1 id="club-title">{club.name}</h1>
                <span className={styles.verifiedBadge}>Verified</span>
                {club.category && (
                  <span className={styles.categoryPill}>{club.category}</span>
                )}
              </div>

              {club.description ? (
                <p className={styles.description}>{club.description}</p>
              ) : (
                <p className={styles.descriptionMuted}>
                  Official verified student organization at HCMUS.
                </p>
              )}

              <div className={styles.linkPills}>
                {club.socialUrl && (
                  <a
                    href={club.socialUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.pillLink}
                  >
                    <span>{isFacebookSocial ? "Facebook" : "Social"}</span>
                    <ExternalLinkIcon />
                  </a>
                )}
                {club.websiteUrl && (
                  <a
                    href={club.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={styles.pillLink}
                  >
                    <span>Website</span>
                    <ExternalLinkIcon />
                  </a>
                )}
                {club.contactEmail && (
                  <a
                    href={`mailto:${club.contactEmail}`}
                    className={styles.pillLink}
                  >
                    <span>Email</span>
                  </a>
                )}
                <Link
                  href={`/events?club=${encodeURIComponent(club.slug)}`}
                  className={styles.pillLink}
                >
                  <span>View in feed</span>
                </Link>
              </div>
            </div>

            <div className={styles.heroActions}>
              <button
                type="button"
                disabled={isMutatingClub}
                className={
                  club.isSubscribed
                    ? styles.followingButton
                    : styles.followButton
                }
                onClick={handleFollowClick}
              >
                {club.isSubscribed ? (
                  <>
                    <CheckIcon size={14} />
                    <span>Following</span>
                  </>
                ) : (
                  <>
                    <PlusIcon size={14} />
                    <span>{isMutatingClub ? "Following..." : "Follow"}</span>
                  </>
                )}
              </button>

              <p className={styles.statsLine}>
                <strong>{club.subscriberCount}</strong>{" "}
                <span>
                  {club.subscriberCount === 1 ? "follower" : "followers"}
                </span>{" "}
                · <strong>{club.memberCount}</strong>{" "}
                <span>
                  {club.memberCount === 1 ? "member" : "members"}
                </span>
              </p>

              {club.isSubscribed && (
                <label className={styles.alertSwitchWrap}>
                  <span className={styles.switchText}>Email alerts</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={club.notifyEmail}
                    aria-label={`Email alerts for ${club.name}`}
                    disabled={isMutatingClub}
                    className={[
                      styles.switchTrack,
                      club.notifyEmail ? styles.switchOn : styles.switchOff,
                    ].join(" ")}
                    onClick={handleToggleEmailAlerts}
                  >
                    <span className={styles.switchThumb} />
                  </button>
                </label>
              )}
            </div>
          </div>
        </section>

        <div
          className={styles.tablist}
          role="group"
          aria-label="Club event lifecycle"
        >
          <button
            type="button"
            aria-pressed={activeTab === "upcoming"}
            className={
              activeTab === "upcoming" ? styles.tabActive : styles.tab
            }
            onClick={() => setActiveTab("upcoming")}
          >
            Upcoming events
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "happening_now"}
            className={
              activeTab === "happening_now" ? styles.tabActive : styles.tab
            }
            onClick={() => setActiveTab("happening_now")}
          >
            Happening Now
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "past"}
            className={activeTab === "past" ? styles.tabActive : styles.tab}
            onClick={() => setActiveTab("past")}
          >
            Past events
          </button>
        </div>

        {visibleEvents.length > 0 ? (
          <div className={styles.eventGrid}>
            {visibleEvents.map((event) => (
              <EventCard
                key={event.id}
                event={event}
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
          <section className={styles.emptyPanel} aria-live="polite">
            <h2>
              {activeTab === "upcoming"
                ? "No upcoming events scheduled"
                : activeTab === "happening_now"
                  ? "No events happening right now"
                  : "No past events recorded"}
            </h2>
            <p>
              {activeTab === "upcoming"
                ? `Follow ${club.name} to be notified when new campus events are published.`
                : "Switch tabs or browse the full campus event feed."}
            </p>
            <div className={styles.emptyActions}>
              {activeTab !== "upcoming" && profile.upcomingEvents.length > 0 ? (
                <button
                  type="button"
                  className={styles.followButton}
                  onClick={() => setActiveTab("upcoming")}
                >
                  View upcoming events
                </button>
              ) : (
                <Link className={styles.pillLink} href="/events">
                  Browse all events
                </Link>
              )}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />

      <UnsubscribeConfirmModal
        isOpen={isUnsubscribeOpen}
        clubName={club.name}
        isSubmitting={isMutatingClub}
        onClose={() => setIsUnsubscribeOpen(false)}
        error={unfollowError}
        onConfirm={handleConfirmUnsubscribe}
      />

      <SubscriptionToast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useTagSubscriptions } from "@/hooks/useTagSubscriptions";
import {
  buildGuestLoginRedirect,
  subscribeClub,
  unsubscribeClub,
} from "@/lib/api/subscriptions";
import {
  formatDrlBadgeText,
  getDrlSectionForCode,
  getDrlSubcategory,
} from "@/lib/events/drl";
import {
  buildGoogleCalendarUrl,
  formatEventDateFull,
  formatEventDateTimeFull,
  formatEventTimeRange,
  formatLocationSummary,
  getClubInitials,
  getLifecycleLabel,
  getLifecycleTone,
  isRegistrationOpen,
} from "@/lib/events/format";
import { toRegistrationEvent } from "@/lib/events/registration";
import type { EventDetailDto } from "@/lib/events/types";
import type { AppRole } from "@/lib/rbac";
import { StatusBadge } from "../shared/StatusBadge";
import { TagChip } from "../shared/TagChip";
import SiteFooter from "../shared/SiteFooter";
import TopNavbar from "../shared/TopNavbar";
import { FollowableTagChip } from "../subscriptions/FollowableTagChip";
import { CheckIcon, PlusIcon } from "../subscriptions/Icons";
import { SubscriptionToast } from "../subscriptions/SubscriptionToast";
import { UnsubscribeConfirmModal } from "../subscriptions/UnsubscribeConfirmModal";
import EventCard from "./EventCard";
import EventRegistrationSection from "../registration/EventRegistrationSection";
import styles from "./EventDetails.module.css";
import EventResourceCard from "./EventResourceCard";

type EventDetailsProps = {
  role?: AppRole;
  event: EventDetailDto;
  isAuthenticated?: boolean;
  hasGoogleCalendarLinked?: boolean;
  initialIsRegistered?: boolean;
  registeredEventIds?: string[];
  initialFollowedTagIds?: string[];
  initialIsSubscribedToClub?: boolean;
  conflictingRegisteredEvents?: Array<{
    id: string;
    slug: string;
    title: string;
    startAt: string | null;
    endAt: string | null;
  }>;
};

export default function EventDetails({
  role = "guest",
  event,
  isAuthenticated = false,
  hasGoogleCalendarLinked = false,
  initialIsRegistered = false,
  registeredEventIds = [],
  initialFollowedTagIds = [],
  initialIsSubscribedToClub = false,
  conflictingRegisteredEvents = [],
}: EventDetailsProps) {
  const registeredSet = new Set(registeredEventIds);
  const [isSubscribedToClub, setIsSubscribedToClub] = useState(
    initialIsSubscribedToClub,
  );
  const [isMutatingClub, setIsMutatingClub] = useState(false);
  const [unfollowError, setUnfollowError] = useState("");
  const [isUnsubscribeOpen, setIsUnsubscribeOpen] = useState(false);
  const [bannerExpanded, setBannerExpanded] = useState(false);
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
    if (!isAuthenticated || !event.club || pendingClubHandledRef.current) return;
    const url = new URL(window.location.href);
    const pendingClub = url.searchParams.get("pendingClub");
    if (!pendingClub) return;

    pendingClubHandledRef.current = true;
    url.searchParams.delete("pendingClub");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);

    void subscribeClub(pendingClub)
      .then((res) => {
        if (res.data.clubId === event.club?.id) {
          setIsSubscribedToClub(true);
        }
        showToast("success", `Following ${event.club?.name ?? "club"}.`);
      })
      .catch((err) => {
        showToast(
          "error",
          err instanceof Error ? err.message : "Unable to follow club.",
        );
      });
  }, [event.club, isAuthenticated, showToast]);

  const handleFollowClubClick = async () => {
    if (!event.club) return;
    if (!isAuthenticated) {
      window.location.assign(
        buildGuestLoginRedirect({ pendingClub: event.club.id }),
      );
      return;
    }

    if (isSubscribedToClub) {
      setUnfollowError("");
      setIsUnsubscribeOpen(true);
      return;
    }

    if (isMutatingClub) return;
    setIsMutatingClub(true);
    try {
      await subscribeClub(event.club.id, true);
      setIsSubscribedToClub(true);
      showToast("success", `Following ${event.club.name}.`);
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
    if (!event.club || isMutatingClub) return;
    setIsMutatingClub(true);
    setUnfollowError("");
    try {
      await unsubscribeClub(event.club.id);
      setIsSubscribedToClub(false);
      setIsUnsubscribeOpen(false);
      showToast("success", `Unfollowed ${event.club.name}.`);
    } catch (err) {
      setUnfollowError(err instanceof Error ? err.message : "Unable to unfollow club. Try again.");
    } finally {
      setIsMutatingClub(false);
    }
  };

  const drlTag = event.tags.find((tag) => tag.slug === "drl");
  const isCancelled = event.publicationStatus === "cancelled";
  const statusTone = isCancelled
    ? "cancelled"
    : getLifecycleTone(event.lifecycle);
  const statusLabel = isCancelled
    ? "Cancelled"
    : getLifecycleLabel(event.lifecycle);
  const drlSubcategory = getDrlSubcategory(event.drlCategory);
  const drlSection = getDrlSectionForCode(event.drlCategory);
  const dateLabel = formatEventDateFull(event.startAt);
  const timeLabel = formatEventTimeRange(event.startAt, event.endAt);
  const clubName = event.club?.name ?? "HCMUS Campus";
  const clubInitials = getClubInitials(clubName);
  const registrationOpen = isRegistrationOpen(event);
  const calendarUrl = buildGoogleCalendarUrl(event);
  const registrationEvent = toRegistrationEvent(event);

  const deadlinePassed = Boolean(
    event.registrationDeadline &&
      new Date() > new Date(event.registrationDeadline),
  );

  let registrationStatusText =
    "Register to save your spot and optionally sync to Google Calendar.";

  if (event.lifecycle === "archived") {
    registrationStatusText = event.registrationDeadline
      ? `Closed · Deadline was ${formatEventDateTimeFull(event.registrationDeadline)}`
      : "Event has ended.";
  } else if (event.registrationDeadline) {
    registrationStatusText = deadlinePassed
      ? `Closed · Deadline was ${formatEventDateTimeFull(event.registrationDeadline)}`
      : `Open until ${formatEventDateTimeFull(event.registrationDeadline)}`;
  }

  return (
    <div className={styles.page}>
      <TopNavbar role={role} />

      <main id="main-content" tabIndex={-1} className={styles.main}>
        <Link className={styles.backLink} href="/events">
          ← Back to feed
        </Link>

        {isCancelled && (
          <div role="alert" className={styles.cancelledBanner}>
            <strong>This event has been cancelled.</strong>
            <span>
              {event.cancelledAt
                ? ` Cancelled on ${formatEventDateTimeFull(event.cancelledAt)}.`
                : ""}
              {event.deletionReason ? ` Reason: ${event.deletionReason}` : ""}
            </span>
          </div>
        )}

        {event.bannerUrl && (
          <div className={`${styles.banner} ${bannerExpanded ? styles.bannerExpanded : ""}`}>
            <button
              type="button"
              className={styles.bannerTrigger}
              aria-expanded={bannerExpanded}
              aria-label={
                bannerExpanded
                  ? "Collapse event banner"
                  : "Expand event banner to view full image"
              }
              onClick={() => setBannerExpanded((prev) => !prev)}
            >
              <img
                className={
                  bannerExpanded
                    ? styles.bannerImageExpanded
                    : styles.bannerImage
                }
                src={event.bannerUrl}
                alt=""
              />
              <span className={styles.bannerTogglePill} aria-hidden="true">
                {bannerExpanded ? "Collapse banner" : "View full banner"}
              </span>
            </button>
          </div>
        )}

        <section className={styles.eventHeading} aria-labelledby="event-title">
          <h1 id="event-title">{event.title}</h1>
          <p className={styles.eventSummary}>
            {dateLabel} · {timeLabel} · {formatLocationSummary(event)}
          </p>
          <div className={styles.badges}>
            <StatusBadge tone={statusTone} shape="label">
              {statusLabel}
            </StatusBadge>
            <StatusBadge>{event.format}</StatusBadge>
            {!event.tags.some((tag) => tag.name === event.category) && (
              <StatusBadge>{event.category}</StatusBadge>
            )}
            {event.tags
              .filter((tag) => tag.slug !== "drl")
              .map((tag) => (
                <FollowableTagChip
                  key={tag.id}
                  tag={tag}
                  isFollowed={followedTagIds.has(tag.id)}
                  isPending={pendingTagIds.has(tag.id)}
                  onToggleFollow={toggleTagFollow}
                />
              ))}
            {drlTag ? (
              <FollowableTagChip
                tag={drlTag}
                label={
                  event.drlCategory || event.drlPoints
                    ? formatDrlBadgeText(event.drlCategory, event.drlPoints)
                    : "DRL eligible"
                }
                tone="drl"
                isFollowed={followedTagIds.has(drlTag.id)}
                isPending={pendingTagIds.has(drlTag.id)}
                onToggleFollow={toggleTagFollow}
              />
            ) : (
              event.hasDrl && (
                <TagChip tone="drl">
                  {formatDrlBadgeText(event.drlCategory, event.drlPoints)}
                </TagChip>
              )
            )}
          </div>
        </section>

        <div className={styles.detailsLayout}>
          <div className={styles.mainColumn}>
            <section
              className={styles.contentPanel}
              aria-labelledby="about-title"
            >
              <h2 id="about-title">About this event</h2>
              {event.description ? (
                <div className={styles.description}>
                  {event.description
                    .split(/\n{2,}/)
                    .map((paragraph) => paragraph.trim())
                    .filter(Boolean)
                    .map((paragraph, index) => (
                      <p key={index}>{paragraph}</p>
                    ))}
                </div>
              ) : (
                <p className={styles.placeholderCopy}>
                  No description has been provided by the organizer yet.
                </p>
              )}
            </section>

            {event.resources.length > 0 && (
              <section
                className={styles.contentPanel}
                aria-labelledby="resources-title"
              >
                <h2 id="resources-title">Resources &amp; materials</h2>

                <EventResourceCard resources={event.resources} />

                {/* <ul className={styles.resourceList}>
                  {event.resources.map((resource) => (
                    <li className={styles.resourceItem} key={resource.id}>
                      <div className={styles.resourceMeta}>
                        <StatusBadge>
                          {RESOURCE_LABELS[resource.resourceType]}
                        </StatusBadge>
                        <a
                          className={styles.resourceLink}
                          href={resource.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          {resource.title} ↗
                        </a>
                      </div>
                      {resource.description && (
                        <p className={styles.resourceDesc}>
                          {resource.description}
                        </p>
                      )}
                    </li>
                  ))}
                </ul> */}
              </section>
            )}

            {event.hasDrl && (
              <section
                className={styles.pointsPanel}
                aria-labelledby="points-title"
              >
                <div className={styles.pointsHeader}>
                  <TagChip tone="drl">
                    {formatDrlBadgeText(event.drlCategory, event.drlPoints)}
                  </TagChip>
                  <h2 id="points-title">Điểm Rèn Luyện</h2>
                </div>
                {drlSubcategory && drlSection ? (
                  <p>
                    <strong>
                      Mục {drlSection.section} · Tiêu chí {drlSubcategory.code}
                    </strong>{" "}
                    — {drlSubcategory.titleVi}
                    {event.drlPoints ? ` (+${event.drlPoints} điểm). ` : ". "}
                    Follow check-in instructions from {clubName} during the
                    session to record attendance.
                  </p>
                ) : (
                  <p>
                    This event is tagged as eligible for HCMUS Điểm Rèn Luyện
                    (student training points). Follow check-in instructions from{" "}
                    {clubName} during the session to record attendance.
                  </p>
                )}
              </section>
            )}
          </div>

          <aside className={styles.sidebar} aria-label="Event information">
            {conflictingRegisteredEvents.length > 0 && (
              <section role="alert" className={styles.conflictPanel}>
                <div className={styles.conflictHeader}>
                  <svg
                    className={styles.conflictIcon}
                    viewBox="0 0 20 20"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={1.8}
                    aria-hidden="true"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M10 3.2 2.6 16.5h14.8L10 3.2Z"
                    />
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M10 8v4m0 2.5h.01"
                    />
                  </svg>
                  <h2 className={styles.conflictTitle}>Schedule conflict</h2>
                </div>
                <ul className={styles.conflictList}>
                  {conflictingRegisteredEvents.map((conflict) => (
                    <li key={conflict.id}>
                      Overlaps with{" "}
                      <Link
                        href={`/events/${conflict.slug}`}
                        className={styles.conflictLink}
                      >
                        &ldquo;{conflict.title}&rdquo;
                      </Link>{" "}
                      ({formatEventDateFull(conflict.startAt)} ·{" "}
                      {formatEventTimeRange(conflict.startAt, conflict.endAt)}), which you registered for.
                    </li>
                  ))}
                </ul>
              </section>
            )}
            <section className={styles.infoPanel}>
              <dl className={styles.infoList}>
                <div>
                  <dt>Date &amp; time</dt>
                  <dd>
                    {dateLabel} · {timeLabel} (GMT+7)
                  </dd>
                </div>
                <div>
                  <dt>Location</dt>
                  <dd>
                    <span>{formatLocationSummary(event)}</span>
                    {event.locationAddress && (
                      <span className={styles.subDetail}>
                        {event.locationAddress}
                      </span>
                    )}
                    {event.meetingUrl && (
                      <a
                        className={styles.inlineLink}
                        href={event.meetingUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Join meeting link ↗
                      </a>
                    )}
                  </dd>
                </div>
                <div>
                  <dt>Format</dt>
                  <dd>{event.format}</dd>
                </div>
                <div>
                  <dt>Registration</dt>
                  <dd>{registrationStatusText}</dd>
                </div>
              </dl>

              {isCancelled ? (
                <button
                  className={styles.registerButton}
                  type="button"
                  disabled
                >
                  Event cancelled
                </button>
              ) : event.lifecycle === "archived" ? (
                <button
                  className={styles.registerButton}
                  type="button"
                  disabled
                >
                  Event ended
                </button>
              ) : deadlinePassed ? (
                <button
                  className={styles.registerButton}
                  type="button"
                  disabled
                >
                  Registration closed
                </button>
              ) : (
                <>
                  <EventRegistrationSection
                    event={registrationEvent}
                    isAuthenticated={isAuthenticated}
                    hasGoogleCalendarLinked={hasGoogleCalendarLinked}
                    initialIsRegistered={initialIsRegistered}
                  />
                  <p className={styles.actionHint}>
                    Registration is saved in Fomous. Google Calendar sync is optional.
                  </p>
                </>
              )}

              {registrationOpen && event.registrationUrl && (
                <a
                  className={styles.calendarButton}
                  href={event.registrationUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  External registration form ↗
                </a>
              )}

              {!isCancelled && calendarUrl && (
                <a
                  className={styles.calendarButton}
                  href={calendarUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  Add to Google Calendar
                </a>
              )}
            </section>

            <section className={styles.hostPanel}>
              <h2>Hosted by</h2>
              {event.club ? (
                <Link
                  href={`/clubs/${event.club.slug}`}
                  className={styles.hostLink}
                >
                  <div className={styles.host}>
                    <span className={styles.clubMark} aria-hidden="true">
                      {clubInitials}
                    </span>
                    <div>
                      <p>{clubName}</p>
                      <span>Verified HCMUS club</span>
                    </div>
                  </div>
                </Link>
              ) : (
                <div className={styles.host}>
                  <span className={styles.clubMark} aria-hidden="true">
                    {clubInitials}
                  </span>
                  <div>
                    <p>{clubName}</p>
                    <span>HCMUS campus event</span>
                  </div>
                </div>
              )}
              {event.club?.description && (
                <p className={styles.clubDescription}>
                  {event.club.description}
                </p>
              )}
              {event.club && (
                <div className={styles.hostActions}>
                  <button
                    type="button"
                    disabled={isMutatingClub}
                    className={
                      isSubscribedToClub
                        ? styles.hostFollowingButton
                        : styles.hostSubscribeButton
                    }
                    onClick={handleFollowClubClick}
                  >
                    {isSubscribedToClub ? (
                      <>
                        <CheckIcon size={13} />
                        <span>Following</span>
                      </>
                    ) : (
                      <>
                        <PlusIcon size={13} />
                        <span>{isMutatingClub ? "Following..." : "Follow"}</span>
                      </>
                    )}
                  </button>
                  <Link
                    className={styles.followButton}
                    href={`/clubs/${event.club.slug}`}
                  >
                    View club profile
                  </Link>
                </div>
              )}
            </section>
          </aside>
        </div>

        {event.relatedEvents.length > 0 && (
          <section className={styles.related} aria-labelledby="related-title">
            <h2 id="related-title">Related events</h2>
            <div className={styles.relatedGrid}>
              {event.relatedEvents.map((relatedEvent) => (
                <EventCard
                  event={relatedEvent}
                  key={relatedEvent.id}
                  isAuthenticated={isAuthenticated}
                  hasGoogleCalendarLinked={hasGoogleCalendarLinked}
                  initialIsRegistered={registeredSet.has(relatedEvent.id)}
                  followedTagIds={followedTagIds}
                  pendingTagIds={pendingTagIds}
                  onToggleTag={toggleTagFollow}
                />
              ))}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />

      <UnsubscribeConfirmModal
        isOpen={isUnsubscribeOpen}
        clubName={clubName}
        isSubmitting={isMutatingClub}
        onClose={() => setIsUnsubscribeOpen(false)}
        error={unfollowError}
        onConfirm={handleConfirmUnsubscribe}
      />

      <SubscriptionToast toast={toast} onDismiss={dismissToast} />
    </div>
  );
}

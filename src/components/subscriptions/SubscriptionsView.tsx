"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  buildGuestLoginRedirect,
  fetchSubscriptionState,
  followTag,
  subscribeClub,
  unfollowTag,
  unsubscribeClub,
  updateClubSubscription,
  updateTagSubscription,
} from "@/lib/api/subscriptions";
import { getClubInitials } from "@/lib/events/format";
import { loginHref, type AppRole } from "@/lib/rbac";
import type { ClubDirectoryItemDto, TagDirectoryItemDto } from "@/types/subscription";
import ClearFiltersButton from "../shared/ClearFiltersButton";
import SiteFooter from "../shared/SiteFooter";
import TopNavbar from "../shared/TopNavbar";
import Modal from "../shared/Modal";
import { CheckIcon, PlusIcon, SearchIcon } from "./Icons";
import { SubscriptionToast } from "./SubscriptionToast";
import { UnsubscribeConfirmModal } from "./UnsubscribeConfirmModal";
import { handleTabListKeyDown } from "../shared/tabListKeyboard";
import styles from "./Subscriptions.module.css";

type SubscriptionsTab = "clubs" | "tags";
type ClubFilterMode = "all" | "subscribed";
type DigestFrequency = "daily" | "weekly" | "off";

interface DigestPreferencesState {
  frequency: DigestFrequency;
  drlOnly: boolean;
}

interface DigestPreviewData {
  preferences: DigestPreferencesState;
  matchingEventCount: number;
  events: Array<{
    id: string;
    title: string;
    slug: string;
    clubName: string;
    startAt: string | null;
    locationSummary: string;
    hasDrl: boolean;
    tagNames: string[];
  }>;
  subject: string;
  text: string;
  html: string;
}

interface SubscriptionsViewProps {
  role: AppRole;
  isAuthenticated: boolean;
  initialClubs: ClubDirectoryItemDto[];
  initialCategories: string[];
  initialTags: TagDirectoryItemDto[];
  initialTab?: SubscriptionsTab;
  initialSearch?: string;
  initialCategory?: string;
  initialFilter?: ClubFilterMode;
  initialDigestPreferences?: DigestPreferencesState;
}

interface ToastState {
  id: number;
  tone: "success" | "error";
  message: string;
}

export default function SubscriptionsView({
  role,
  isAuthenticated,
  initialClubs,
  initialCategories,
  initialTags,
  initialTab = "clubs",
  initialSearch = "",
  initialCategory = "all",
  initialFilter = "all",
  initialDigestPreferences = {
    frequency: "daily",
    drlOnly: false,
  },
}: SubscriptionsViewProps) {
  const router = useRouter();
  const [clubs, setClubs] = useState<ClubDirectoryItemDto[]>(initialClubs);
  const [tags, setTags] = useState<TagDirectoryItemDto[]>(initialTags);
  const [activeTab, setActiveTab] = useState<SubscriptionsTab>(initialTab);
  const [clubSearch, setClubSearch] = useState(initialSearch);
  const [clubCategory, setClubCategory] = useState(initialCategory);
  const [clubFilter, setClubFilter] = useState<ClubFilterMode>(initialFilter);
  const [tagSearch, setTagSearch] = useState("");
  const [pendingClubIds, setPendingClubIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [pendingTagIds, setPendingTagIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [unfollowError, setUnfollowError] = useState("");
  const [unsubscribeTarget, setUnsubscribeTarget] =
    useState<ClubDirectoryItemDto | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [digestFrequency, setDigestFrequency] = useState<DigestFrequency>(
    initialDigestPreferences.frequency,
  );
  const [digestDrlOnly, setDigestDrlOnly] = useState(
    initialDigestPreferences.drlOnly,
  );
  const [savingDigest, setSavingDigest] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [digestPreview, setDigestPreview] = useState<DigestPreviewData | null>(
    null,
  );
  const pendingHandledRef = useRef(false);
  const dirtyClubIdsRef = useRef<Set<string>>(new Set());
  const dirtyTagIdsRef = useRef<Set<string>>(new Set());

  const showToast = (tone: "success" | "error", message: string) => {
    setToast({ id: Date.now(), tone, message });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((current) => (current?.id === toast.id ? null : current));
    }, 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Reconcile against live database state so client router cache cannot show stale follows.
  useEffect(() => {
    if (!isAuthenticated) return;
    const controller = new AbortController();
    fetchSubscriptionState(controller.signal)
      .then(({ data }) => {
        if (controller.signal.aborted) return;
        const clubSubMap = new Map(
          data.clubs.map((c) => [c.clubId, c.notifyEmail]),
        );
        const tagSubMap = new Map(
          data.tags.map((t) => [t.tagId, t.notifyEmail]),
        );

        setClubs((prev) =>
          prev.map((item) => {
            if (dirtyClubIdsRef.current.has(item.id)) return item;
            const liveNotify = clubSubMap.get(item.id);
            const liveSub = liveNotify !== undefined;
            if (
              item.isSubscribed === liveSub &&
              (!liveSub || item.notifyEmail === liveNotify)
            ) {
              return item;
            }
            const countDelta =
              item.isSubscribed === liveSub ? 0 : liveSub ? 1 : -1;
            return {
              ...item,
              isSubscribed: liveSub,
              notifyEmail: liveNotify ?? true,
              subscriberCount: Math.max(0, item.subscriberCount + countDelta),
            };
          }),
        );

        setTags((prev) =>
          prev.map((item) => {
            if (dirtyTagIdsRef.current.has(item.id)) return item;
            const liveNotify = tagSubMap.get(item.id);
            const liveFollow = liveNotify !== undefined;
            if (
              item.isFollowed === liveFollow &&
              (!liveFollow || item.notifyEmail === liveNotify)
            ) {
              return item;
            }
            const countDelta =
              item.isFollowed === liveFollow ? 0 : liveFollow ? 1 : -1;
            return {
              ...item,
              isFollowed: liveFollow,
              notifyEmail: liveNotify ?? true,
              followerCount: Math.max(0, item.followerCount + countDelta),
            };
          }),
        );
      })
      .catch(() => {
        // Keep SSR state if background refresh is aborted or fails.
      });
    return () => controller.abort();
  }, [isAuthenticated]);

  // Complete pending guest subscribe/follow intent on Auth0 return (UC10 Alt 3, UC11 Alt 3).
  useEffect(() => {
    if (!isAuthenticated || pendingHandledRef.current) return;

    const url = new URL(window.location.href);
    const pendingClub = url.searchParams.get("pendingClub");
    const pendingTag = url.searchParams.get("pendingTag");
    if (!pendingClub && !pendingTag) return;

    pendingHandledRef.current = true;
    url.searchParams.delete("pendingClub");
    url.searchParams.delete("pendingTag");
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);

    if (pendingClub) {
      dirtyClubIdsRef.current.add(pendingClub);
      void subscribeClub(pendingClub)
        .then((res) => {
          setClubs((prev) =>
            prev.map((club) =>
              club.id === res.data.clubId
                ? {
                    ...club,
                    isSubscribed: true,
                    notifyEmail: res.data.notifyEmail,
                    subscriberCount: res.meta.subscriberCount,
                  }
                : club,
            ),
          );
          showToast("success", "Following club updates.");
          router.refresh();
        })
        .catch((err) => {
          showToast(
            "error",
            err instanceof Error ? err.message : "Unable to follow club.",
          );
        });
    }

    if (pendingTag) {
      dirtyTagIdsRef.current.add(pendingTag);
      void followTag(pendingTag)
        .then((res) => {
          setTags((prev) =>
            prev.map((tag) =>
              tag.id === res.data.tagId
                ? {
                    ...tag,
                    isFollowed: true,
                    notifyEmail: res.data.notifyEmail,
                    followerCount: res.meta.followerCount,
                  }
                : tag,
            ),
          );
          showToast("success", "Tag followed for event updates.");
          router.refresh();
        })
        .catch((err) => {
          showToast(
            "error",
            err instanceof Error ? err.message : "Unable to follow tag.",
          );
        });
    }
  }, [isAuthenticated, router]);

  const switchTab = (nextTab: SubscriptionsTab) => {
    setActiveTab(nextTab);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", nextTab);
    window.history.replaceState({}, "", url.pathname + url.search + url.hash);
  };

  const subscribedClubs = useMemo(
    () => clubs.filter((club) => club.isSubscribed),
    [clubs],
  );
  const followedTags = useMemo(
    () => tags.filter((tag) => tag.isFollowed),
    [tags],
  );
  const emailAlertsActiveCount = useMemo(
    () =>
      subscribedClubs.filter((c) => c.notifyEmail).length +
      followedTags.filter((t) => t.notifyEmail).length,
    [subscribedClubs, followedTags],
  );

  const filteredClubs = useMemo(() => {
    const q = clubSearch.trim().toLowerCase();
    return clubs.filter((club) => {
      if (clubFilter === "subscribed" && !club.isSubscribed) return false;
      if (clubCategory !== "all" && club.category !== clubCategory) return false;
      if (q) {
        const matchesName = club.name.toLowerCase().includes(q);
        const matchesDesc = (club.description ?? "").toLowerCase().includes(q);
        const matchesCat = (club.category ?? "").toLowerCase().includes(q);
        if (!matchesName && !matchesDesc && !matchesCat) return false;
      }
      return true;
    });
  }, [clubs, clubSearch, clubCategory, clubFilter]);

  const filteredTags = useMemo(() => {
    const q = tagSearch.trim().toLowerCase();
    if (!q) return tags;
    return tags.filter(
      (tag) =>
        tag.name.toLowerCase().includes(q) ||
        (tag.description ?? "").toLowerCase().includes(q),
    );
  }, [tags, tagSearch]);

  const hasClubFilters =
    Boolean(clubSearch.trim()) ||
    clubCategory !== "all" ||
    clubFilter !== "all";
  const browsingFollowedClubs = clubFilter === "subscribed" && !clubSearch.trim();

  const clearClubFilters = () => {
    setClubSearch("");
    setClubCategory("all");
    setClubFilter("all");
  };

  const handleSubscribeClub = async (club: ClubDirectoryItemDto) => {
    if (!isAuthenticated) {
      window.location.assign(
        buildGuestLoginRedirect({ pendingClub: club.id, tab: "clubs" }),
      );
      return;
    }
    if (pendingClubIds.has(club.id)) return;

    dirtyClubIdsRef.current.add(club.id);
    setPendingClubIds((prev) => new Set(prev).add(club.id));
    try {
      const res = await subscribeClub(club.id, true);
      setClubs((prev) =>
        prev.map((item) =>
          item.id === club.id
            ? {
                ...item,
                isSubscribed: true,
                notifyEmail: res.data.notifyEmail,
                subscriberCount: res.meta.subscriberCount,
              }
            : item,
        ),
      );
      showToast("success", `Following ${club.name}.`);
      router.refresh();
    } catch (err) {
      showToast(
        "error",
        err instanceof Error ? err.message : "Unable to follow club.",
      );
    } finally {
      setPendingClubIds((prev) => {
        const next = new Set(prev);
        next.delete(club.id);
        return next;
      });
    }
  };

  const handleConfirmUnsubscribe = async () => {
    if (!unsubscribeTarget) return;
    const club = unsubscribeTarget;
    if (pendingClubIds.has(club.id)) return;

    dirtyClubIdsRef.current.add(club.id);
    setPendingClubIds((prev) => new Set(prev).add(club.id));
    setUnfollowError("");
    try {
      const res = await unsubscribeClub(club.id);
      setClubs((prev) =>
        prev.map((item) =>
          item.id === club.id
            ? {
                ...item,
                isSubscribed: false,
                notifyEmail: true,
                subscriberCount: res.meta.subscriberCount,
              }
            : item,
        ),
      );
      setUnsubscribeTarget(null);
      showToast("success", `Unfollowed ${club.name}.`);
      router.refresh();
    } catch (err) {
      setUnfollowError(err instanceof Error ? err.message : "Unable to unfollow club. Try again.");
    } finally {
      setPendingClubIds((prev) => {
        const next = new Set(prev);
        next.delete(club.id);
        return next;
      });
    }
  };

  const handleToggleClubEmail = async (club: ClubDirectoryItemDto) => {
    if (!isAuthenticated || !club.isSubscribed || pendingClubIds.has(club.id)) {
      return;
    }
    const nextValue = !club.notifyEmail;
    dirtyClubIdsRef.current.add(club.id);
    setPendingClubIds((prev) => new Set(prev).add(club.id));
    setClubs((prev) =>
      prev.map((item) =>
        item.id === club.id ? { ...item, notifyEmail: nextValue } : item,
      ),
    );

    try {
      await updateClubSubscription(club.id, nextValue);
      showToast(
        "success",
        nextValue
          ? `Email alerts enabled for ${club.name}.`
          : `Email alerts paused for ${club.name}.`,
      );
      router.refresh();
    } catch (err) {
      setClubs((prev) =>
        prev.map((item) =>
          item.id === club.id ? { ...item, notifyEmail: !nextValue } : item,
        ),
      );
      showToast(
        "error",
        err instanceof Error ? err.message : "Unable to update preference.",
      );
    } finally {
      setPendingClubIds((prev) => {
        const next = new Set(prev);
        next.delete(club.id);
        return next;
      });
    }
  };

  const handleToggleTagFollow = async (tag: TagDirectoryItemDto) => {
    if (!isAuthenticated) {
      window.location.assign(
        buildGuestLoginRedirect({ pendingTag: tag.id, tab: "tags" }),
      );
      return;
    }
    if (pendingTagIds.has(tag.id)) return;

    const wasFollowed = tag.isFollowed;
    dirtyTagIdsRef.current.add(tag.id);
    setPendingTagIds((prev) => new Set(prev).add(tag.id));
    setTags((prev) =>
      prev.map((item) =>
        item.id === tag.id
          ? {
              ...item,
              isFollowed: !wasFollowed,
              followerCount: Math.max(
                0,
                item.followerCount + (wasFollowed ? -1 : 1),
              ),
            }
          : item,
      ),
    );

    try {
      if (wasFollowed) {
        const res = await unfollowTag(tag.id);
        setTags((prev) =>
          prev.map((item) =>
            item.id === tag.id
              ? {
                  ...item,
                  isFollowed: false,
                  notifyEmail: true,
                  followerCount: res.meta.followerCount,
                }
              : item,
          ),
        );
        showToast("success", `Unfollowed ${tag.name} tag.`);
      } else {
        const res = await followTag(tag.id, true);
        setTags((prev) =>
          prev.map((item) =>
            item.id === tag.id
              ? {
                  ...item,
                  isFollowed: true,
                  notifyEmail: res.data.notifyEmail,
                  followerCount: res.meta.followerCount,
                }
              : item,
          ),
        );
        showToast("success", `Following ${tag.name} tag.`);
      }
      router.refresh();
    } catch (err) {
      setTags((prev) =>
        prev.map((item) =>
          item.id === tag.id
            ? {
                ...item,
                isFollowed: wasFollowed,
                followerCount: tag.followerCount,
              }
            : item,
        ),
      );
      showToast(
        "error",
        err instanceof Error ? err.message : "Unable to update tag follow.",
      );
    } finally {
      setPendingTagIds((prev) => {
        const next = new Set(prev);
        next.delete(tag.id);
        return next;
      });
    }
  };

  const handleToggleTagEmail = async (tag: TagDirectoryItemDto) => {
    if (!isAuthenticated || !tag.isFollowed || pendingTagIds.has(tag.id)) {
      return;
    }
    const nextValue = !tag.notifyEmail;
    dirtyTagIdsRef.current.add(tag.id);
    setPendingTagIds((prev) => new Set(prev).add(tag.id));
    setTags((prev) =>
      prev.map((item) =>
        item.id === tag.id ? { ...item, notifyEmail: nextValue } : item,
      ),
    );

    try {
      await updateTagSubscription(tag.id, nextValue);
      showToast(
        "success",
        nextValue
          ? `Email alerts enabled for ${tag.name}.`
          : `Email alerts paused for ${tag.name}.`,
      );
      router.refresh();
    } catch (err) {
      setTags((prev) =>
        prev.map((item) =>
          item.id === tag.id ? { ...item, notifyEmail: !nextValue } : item,
        ),
      );
      showToast(
        "error",
        err instanceof Error ? err.message : "Unable to update preference.",
      );
    } finally {
      setPendingTagIds((prev) => {
        const next = new Set(prev);
        next.delete(tag.id);
        return next;
      });
    }
  };

  const handleSaveDigestSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthenticated || savingDigest) return;
    setSavingDigest(true);
    try {
      const res = await fetch("/api/subscriptions/digest", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          frequency: digestFrequency,
          drlOnly: digestDrlOnly,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.data) {
        showToast(
          "error",
          body?.error?.message || "Unable to save digest settings.",
        );
        return;
      }
      setDigestFrequency(body.data.frequency);
      setDigestDrlOnly(Boolean(body.data.drlOnly));
      showToast("success", "Digest preferences saved.");
    } catch {
      showToast("error", "Unable to save digest settings.");
    } finally {
      setSavingDigest(false);
    }
  };

  const handleOpenDigestPreview = async () => {
    if (!isAuthenticated) return;
    setPreviewOpen(true);
    setPreviewLoading(true);
    setPreviewError(null);
    try {
      const res = await fetch("/api/subscriptions/digest/preview", {
        cache: "no-store",
      });
      const body = await res.json().catch(() => null);
      if (!res.ok || !body?.data) {
        setPreviewError(body?.error?.message || "Unable to load email preview.");
        return;
      }
      setDigestPreview(body.data as DigestPreviewData);
    } catch {
      setPreviewError("Unable to load email preview.");
    } finally {
      setPreviewLoading(false);
    }
  };

  return (
    <div className={styles.page}>
      <TopNavbar role={role} />

      <main id="main-content" tabIndex={-1} className={styles.main}>
        <header className={styles.headerBlock}>
          <div className={styles.headerTitleRow}>
            <div>
              <h1>Subscriptions &amp; notifications</h1>
            </div>
          </div>

          {!isAuthenticated && (
            <div className={styles.guestBanner} role="region" aria-label="Sign in prompt">
              <p>
                Sign in with your campus account to save followed clubs and
                alert settings.
              </p>
              <Link
                className={styles.primaryButton}
                href={loginHref(`/subscriptions?tab=${activeTab}`)}
              >
                Sign in to follow
              </Link>
            </div>
          )}
        </header>

        <div className={styles.layout}>
          <div className={styles.primaryColumn}>
            <div
              className={styles.tablist}
              role="tablist"
              aria-label="Subscription categories"
              onKeyDown={handleTabListKeyDown}
            >
              <button
                type="button"
                role="tab"
                id="tab-clubs"
                aria-selected={activeTab === "clubs"}
                aria-controls={activeTab === "clubs" ? "panel-clubs" : undefined}
                tabIndex={activeTab === "clubs" ? 0 : -1}
                className={
                  activeTab === "clubs" ? styles.tabActive : styles.tab
                }
                onClick={() => switchTab("clubs")}
              >
                Clubs
              </button>
              <button
                type="button"
                role="tab"
                id="tab-tags"
                aria-selected={activeTab === "tags"}
                aria-controls={activeTab === "tags" ? "panel-tags" : undefined}
                tabIndex={activeTab === "tags" ? 0 : -1}
                className={activeTab === "tags" ? styles.tabActive : styles.tab}
                onClick={() => switchTab("tags")}
              >
                Event Tags
              </button>
            </div>

            {activeTab === "clubs" ? (
              <section
                id="panel-clubs"
                role="tabpanel"
                aria-labelledby="tab-clubs"
                className={styles.tabPanel}
              >
                <div className={styles.filterCard}>
                  <label className={styles.searchField}>
                    <SearchIcon className={styles.searchIcon} />
                    <input
                      type="search"
                      value={clubSearch}
                      onChange={(e) => setClubSearch(e.currentTarget.value)}
                      placeholder="Search clubs by name or description"
                      aria-label="Search clubs by name or description"
                    />
                  </label>

                  <div className={styles.filterControls}>
                    <label className={styles.selectWrap}>
                      <span className={styles.srOnly}>Filter by category</span>
                      <select
                        value={clubCategory}
                        onChange={(e) => setClubCategory(e.currentTarget.value)}
                        aria-label="Filter clubs by category"
                      >
                        <option value="all">All categories</option>
                        {initialCategories.map((category) => (
                          <option key={category} value={category}>
                            {category}
                          </option>
                        ))}
                      </select>
                    </label>

                    <div
                      className={styles.segmented}
                      role="group"
                      aria-label="Filter by subscription status"
                    >
                      <button
                        type="button"
                        className={
                          clubFilter === "all"
                            ? styles.segmentActive
                            : styles.segment
                        }
                        onClick={() => setClubFilter("all")}
                      >
                        All clubs
                      </button>
                      <button
                        type="button"
                        className={
                          clubFilter === "subscribed"
                            ? styles.segmentActive
                            : styles.segment
                        }
                        onClick={() => setClubFilter("subscribed")}
                      >
                        Subscribed
                      </button>
                    </div>

                    {hasClubFilters && (
                      <ClearFiltersButton
                        className={styles.clearFilters}
                        onClick={clearClubFilters}
                      />
                    )}
                  </div>
                </div>

                {filteredClubs.length > 0 ? (
                  <div className={styles.sectionCard}>
                    <div className={styles.listHeader}>
                      <h2>Club directory</h2>
                    </div>
                    <ul className={styles.directoryList}>
                      {filteredClubs.map((club) => {
                        const isBusy = pendingClubIds.has(club.id);
                        return (
                          <li key={club.id} className={styles.directoryRow}>
                            <Link
                              href={`/clubs/${club.slug}`}
                              className={styles.clubAvatar}
                              aria-label={`${club.name} profile`}
                            >
                              {club.logoUrl ? (
                                <img
                                  src={club.logoUrl}
                                  alt={club.name}
                                  className={styles.clubAvatarImg}
                                />
                              ) : (
                                <span>{getClubInitials(club.name)}</span>
                              )}
                            </Link>

                            <div className={styles.rowBody}>
                              <div className={styles.rowTitleLine}>
                                <Link
                                  href={`/clubs/${club.slug}`}
                                  className={styles.clubNameLink}
                                >
                                  {club.name}
                                </Link>
                                <span className={styles.verifiedBadge}>
                                  Verified
                                </span>
                                {club.category && (
                                  <span className={styles.categoryPill}>
                                    {club.category}
                                  </span>
                                )}
                              </div>

                              {club.description && (
                                <p className={styles.rowDescription}>
                                  {club.description}
                                </p>
                              )}

                              <p className={styles.rowMeta}>
                                {club.subscriberCount}{" "}
                                {club.subscriberCount === 1
                                  ? "follower"
                                  : "followers"}{" "}
                                · {club.upcomingEventCount}{" "}
                                {club.upcomingEventCount === 1
                                  ? "upcoming event"
                                  : "upcoming events"}
                              </p>
                            </div>

                            <div className={styles.rowActions}>
                              {club.isSubscribed && (
                                <label className={styles.alertSwitchWrap}>
                                  <span className={styles.switchText}>
                                    Email alerts
                                  </span>
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={club.notifyEmail}
                                    aria-label={`Email alerts for ${club.name}`}
                                    disabled={isBusy}
                                    className={[
                                      styles.switchTrack,
                                      club.notifyEmail
                                        ? styles.switchOn
                                        : styles.switchOff,
                                    ].join(" ")}
                                    onClick={() => handleToggleClubEmail(club)}
                                  >
                                    <span className={styles.switchThumb} />
                                  </button>
                                </label>
                              )}

                              {club.isSubscribed ? (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  className={styles.followingButton}
                                  onClick={() => {
                                    setUnfollowError("");
                                    setUnsubscribeTarget(club);
                                  }}
                                >
                                  <CheckIcon size={14} />
                                  <span>Following</span>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  className={styles.followButton}
                                  onClick={() => handleSubscribeClub(club)}
                                >
                                  <PlusIcon size={14} />
                                  <span>
                                    {isBusy ? "Following..." : "Follow"}
                                  </span>
                                </button>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <div className={styles.emptyCard}>
                    <h2>
                      {browsingFollowedClubs
                        ? "No followed clubs yet"
                        : "No matching clubs found"}
                    </h2>
                    <p>
                      {browsingFollowedClubs
                        ? "Follow student organizations to get notified when they post new events."
                        : "Try a different keyword or reset your category filters."}
                    </p>
                    {browsingFollowedClubs ? (
                      <button
                        type="button"
                        className={styles.primaryButton}
                        onClick={clearClubFilters}
                      >
                        Browse all clubs
                      </button>
                    ) : (
                      <ClearFiltersButton onClick={clearClubFilters} />
                    )}
                  </div>
                )}
              </section>
            ) : (
              <section
                id="panel-tags"
                role="tabpanel"
                aria-labelledby="tab-tags"
                className={styles.tabPanel}
              >
                <div className={styles.filterCard}>
                  <div className={styles.searchField}>
                    <SearchIcon className={styles.searchIcon} />
                    <input
                      type="search"
                      value={tagSearch}
                      onChange={(e) => setTagSearch(e.currentTarget.value)}
                      placeholder="Filter tags by name or description"
                      aria-label="Filter tags by name or description"
                      className={styles.searchInputWithClear}
                    />
                    {tagSearch.trim() && (
                      <button
                        type="button"
                        className={styles.inlineClearButton}
                        onClick={() => setTagSearch("")}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                </div>

                {filteredTags.length > 0 ? (
                  <div className={styles.sectionCard}>
                    <div className={styles.listHeader}>
                      <h2>Event taxonomy tags</h2>
                    </div>
                    <ul className={styles.directoryList}>
                      {filteredTags.map((tag) => {
                        const isBusy = pendingTagIds.has(tag.id);
                        const isDrl = tag.slug === "drl";
                        return (
                          <li key={tag.id} className={styles.directoryRow}>
                            <div className={styles.rowBody}>
                              <div className={styles.rowTitleLine}>
                                <Link
                                  href={`/events?tag=${encodeURIComponent(tag.slug)}`}
                                  className={[
                                    styles.tagPillLink,
                                    isDrl ? styles.tagPillDrl : "",
                                  ]
                                    .filter(Boolean)
                                    .join(" ")}
                                >
                                  {!isDrl && tag.color && (
                                    <span
                                      className={styles.colorSwatch}
                                      style={{ backgroundColor: tag.color }}
                                      aria-hidden="true"
                                    />
                                  )}
                                  <span>{tag.name}</span>
                                </Link>
                                <span className={styles.rowMetaInline}>
                                  {tag.eventCount}{" "}
                                  {tag.eventCount === 1 ? "event" : "events"} ·{" "}
                                  {tag.followerCount}{" "}
                                  {tag.followerCount === 1
                                    ? "follower"
                                    : "followers"}
                                </span>
                              </div>
                              {tag.description && (
                                <p className={styles.rowDescription}>
                                  {tag.description}
                                </p>
                              )}
                            </div>

                            <div className={styles.rowActions}>
                              {tag.isFollowed && (
                                <label className={styles.alertSwitchWrap}>
                                  <span className={styles.switchText}>
                                    Email alerts
                                  </span>
                                  <button
                                    type="button"
                                    role="switch"
                                    aria-checked={tag.notifyEmail}
                                    aria-label={`Email alerts for ${tag.name} tag`}
                                    disabled={isBusy}
                                    className={[
                                      styles.switchTrack,
                                      tag.notifyEmail
                                        ? styles.switchOn
                                        : styles.switchOff,
                                    ].join(" ")}
                                    onClick={() => handleToggleTagEmail(tag)}
                                  >
                                    <span className={styles.switchThumb} />
                                  </button>
                                </label>
                              )}

                              <div className={styles.tagToggleGroup}>
                                <span className={styles.switchLabel}>
                                  {tag.isFollowed ? "Following" : "Follow"}
                                </span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={tag.isFollowed}
                                  aria-label={
                                    tag.isFollowed
                                      ? `Unfollow ${tag.name} tag`
                                      : `Follow ${tag.name} tag`
                                  }
                                  disabled={isBusy}
                                  className={[
                                    styles.switchTrack,
                                    tag.isFollowed
                                      ? isDrl
                                        ? styles.switchDrl
                                        : styles.switchOn
                                      : styles.switchOff,
                                  ].join(" ")}
                                  onClick={() => handleToggleTagFollow(tag)}
                                >
                                  <span className={styles.switchThumb} />
                                </button>
                              </div>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <div className={styles.emptyCard}>
                    <h2>No matching tags found</h2>
                    <p>Clear your search to see all active campus event tags.</p>
                    <button
                      type="button"
                      className={styles.primaryButton}
                      onClick={() => setTagSearch("")}
                    >
                      Clear search
                    </button>
                  </div>
                )}
              </section>
            )}
          </div>

          <aside className={styles.sidebarColumn} aria-label="Subscription summary">
            <section className={styles.sectionCard}>
              <h2 className={styles.sidebarTitle}>Your subscriptions</h2>
              {isAuthenticated ? (
                <>
                  <dl className={styles.summaryList}>
                    <div>
                      <dt>Followed clubs</dt>
                      <dd>{subscribedClubs.length}</dd>
                    </div>
                    <div>
                      <dt>Followed tags</dt>
                      <dd>{followedTags.length}</dd>
                    </div>
                    <div>
                      <dt>Email alerts active</dt>
                      <dd>{emailAlertsActiveCount}</dd>
                    </div>
                  </dl>

                  {subscribedClubs.length > 0 && (
                    <div className={styles.quickGroup}>
                      <h3>Clubs</h3>
                      <div className={styles.quickPills}>
                        {subscribedClubs.map((club) => (
                          <Link
                            key={club.id}
                            href={`/clubs/${club.slug}`}
                            className={styles.quickLinkPill}
                          >
                            {club.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {followedTags.length > 0 && (
                    <div className={styles.quickGroup}>
                      <h3>Tags</h3>
                      <div className={styles.quickPills}>
                        {followedTags.map((tag) => (
                          <Link
                            key={tag.id}
                            href={`/events?tag=${encodeURIComponent(tag.slug)}`}
                            className={[
                              styles.quickTagPill,
                              tag.slug === "drl" ? styles.tagPillDrl : "",
                            ]
                              .filter(Boolean)
                              .join(" ")}
                          >
                            {tag.slug !== "drl" && tag.color && (
                              <span
                                className={styles.colorSwatch}
                                style={{ backgroundColor: tag.color }}
                                aria-hidden="true"
                              />
                            )}
                            <span>{tag.name}</span>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <p className={styles.sidebarCopy}>
                  Sign in with your HCMUS account to track followed clubs and
                  tags here.
                </p>
              )}
            </section>

            {tags.length > 0 && (
              <section
                className={styles.sectionCard}
                aria-labelledby="tag-color-guide-heading"
              >
                <h2
                  id="tag-color-guide-heading"
                  className={styles.sidebarTitle}
                >
                  Tag color guide
                </h2>
                <ul className={styles.colorGuideList}>
                  {tags.map((tag) => {
                    const swatchColor =
                      tag.slug === "drl"
                        ? "#b45309"
                        : tag.color || "#5b626b";
                    return (
                      <li key={tag.id} className={styles.colorGuideItem}>
                        <span
                          className={styles.colorGuideDot}
                          style={{ backgroundColor: swatchColor }}
                          aria-hidden="true"
                        />
                        <div className={styles.colorGuideBody}>
                          <Link
                            href={`/events?tag=${encodeURIComponent(tag.slug)}`}
                            className={styles.colorGuideName}
                          >
                            {tag.name}
                          </Link>
                          {tag.description && (
                            <p className={styles.colorGuideDesc}>
                              {tag.description}
                            </p>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            <section className={styles.sectionCard} aria-labelledby="digest-settings-heading">
              <h2 id="digest-settings-heading" className={styles.sidebarTitle}>
                Email digest settings
              </h2>
              {isAuthenticated ? (
                <form
                  onSubmit={handleSaveDigestSettings}
                  className={styles.digestForm}
                >
                  <label className={styles.digestField} htmlFor="digest-frequency">
                    Frequency
                    <select
                      id="digest-frequency"
                      className={styles.digestSelect}
                      value={digestFrequency}
                      onChange={(e) =>
                        setDigestFrequency(e.currentTarget.value as DigestFrequency)
                      }
                    >
                      <option value="daily">Daily</option>
                      <option value="weekly">Weekly (Mondays)</option>
                      <option value="off">Off</option>
                    </select>
                  </label>

                  <p className={styles.digestScheduleNote}>
                    Dispatches at 07:00 GMT+7 · Weekly sends every Monday.
                  </p>

                  <div className={styles.digestSwitchRow}>
                    <span
                      id="digest-drl-only-label"
                      className={styles.digestSwitchLabel}
                    >
                      Notify for DRL events only
                    </span>
                    <button
                      id="digest-drl-only"
                      type="button"
                      role="switch"
                      aria-checked={digestDrlOnly}
                      aria-labelledby="digest-drl-only-label"
                      className={[
                        styles.switchTrack,
                        digestDrlOnly ? styles.switchOn : styles.switchOff,
                      ].join(" ")}
                      onClick={() => setDigestDrlOnly((prev) => !prev)}
                    >
                      <span className={styles.switchThumb} />
                    </button>
                  </div>

                  <div className={styles.digestActions}>
                    <button
                      type="submit"
                      disabled={savingDigest}
                      className={styles.primaryButton}
                    >
                      {savingDigest ? "Saving..." : "Save settings"}
                    </button>
                    <button
                      type="button"
                      className={styles.digestSecondaryButton}
                      onClick={() => void handleOpenDigestPreview()}
                    >
                      View full template
                    </button>
                  </div>
                </form>
              ) : (
                <p className={styles.sidebarCopy}>
                  Sign in to configure your email digest schedule and preview upcoming alerts.
                </p>
              )}
              <p className={styles.sidebarNote}>
                New follows enable email alerts by default. Use the{" "}
                <strong>Email alerts</strong> toggle on any followed club or tag
                to pause updates without unfollowing.
              </p>
            </section>
          </aside>
        </div>
      </main>

      <SiteFooter />

      <UnsubscribeConfirmModal
        isOpen={Boolean(unsubscribeTarget)}
        clubName={unsubscribeTarget?.name ?? ""}
        isSubmitting={
          unsubscribeTarget ? pendingClubIds.has(unsubscribeTarget.id) : false
        }
        onClose={() => setUnsubscribeTarget(null)}
        error={unfollowError}
        onConfirm={handleConfirmUnsubscribe}
      />

      <SubscriptionToast toast={toast} onDismiss={() => setToast(null)} />

      {previewOpen && (
        <Modal
          aria-label="Email digest preview"
          onDismiss={() => setPreviewOpen(false)}
          style={{ maxWidth: 640 }}
        >
          <div className={styles.previewDialogBody}>
            <div className={styles.previewDialogHeader}>
              <h2 className={styles.previewDialogTitle}>
                Email digest preview
              </h2>
              <button
                type="button"
                className={styles.digestSecondaryButton}
                onClick={() => setPreviewOpen(false)}
              >
                Close
              </button>
            </div>

            {previewLoading ? (
              <p role="status" className={styles.sidebarCopy}>
                Building digest preview…
              </p>
            ) : previewError ? (
              <p role="alert" className={styles.previewError}>
                {previewError}
              </p>
            ) : digestPreview ? (
              <>
                <div className={styles.previewMeta}>
                  <div>
                    Subject:{" "}
                    <span className={styles.previewSubject}>
                      {digestPreview.subject}
                    </span>
                  </div>
                  <div>
                    Schedule:{" "}
                    {digestPreview.preferences.frequency === "weekly"
                      ? "Weekly (Mondays at 07:00 GMT+7)"
                      : digestPreview.preferences.frequency === "off"
                        ? "Off"
                        : "Daily (07:00 GMT+7)"}
                    {digestPreview.preferences.drlOnly
                      ? " · DRL events only"
                      : ""}
                  </div>
                </div>
                {digestPreview.events.length === 0 ? (
                  <p className={styles.previewEmpty}>
                    No upcoming events in the next 7 days match your current followed clubs, tags, and DRL filter.
                  </p>
                ) : (
                  <ul className={styles.previewEventList}>
                    {digestPreview.events.map((event) => (
                      <li key={event.id} className={styles.previewEventItem}>
                        <div className={styles.previewEventTitle}>
                          {event.title}
                        </div>
                        <div className={styles.previewEventMeta}>
                          {event.clubName} · {event.locationSummary}
                          {event.hasDrl ? " · DRL" : ""}
                        </div>
                        {event.tagNames.length > 0 && (
                          <div className={styles.previewEventMeta}>
                            Tags: {event.tagNames.join(", ")}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
                <pre className={styles.previewTemplate}>
                  {digestPreview.text}
                </pre>
              </>
            ) : null}
          </div>
        </Modal>
      )}
    </div>
  );
}

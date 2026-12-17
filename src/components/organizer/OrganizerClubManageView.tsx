"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ClubAnnouncementAudience } from "@/database/schema";
import type {
  ClubAnnouncementDto,
  ClubCandidateUserDto,
  ClubMemberDto,
  OrganizerClubDto,
} from "@/lib/clubs/types";
import { CLUB_CATEGORIES } from "@/lib/clubs/validation";
import { formatEventDateFull, getClubInitials } from "@/lib/events/format";
import type { OrganizerEventDto } from "@/lib/events/types";
import { StatusBadge } from "../shared/StatusBadge";
import styles from "./Organizer.module.css";

type ClubTab = "members" | "notifications" | "profile";

function parseClubTab(raw: string | null): ClubTab {
  if (raw === "notifications") return "notifications";
  if (raw === "profile") return "profile";
  return "members";
}

export default function OrganizerClubManageView({
  initialClub,
}: {
  initialClub: OrganizerClubDto;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTab = parseClubTab(searchParams.get("tab"));
  const initialEventId = searchParams.get("eventId") ?? "";

  const [club, setClub] = useState<OrganizerClubDto>(initialClub);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Members Roster state
  const [memberRoleFilter, setMemberRoleFilter] = useState<
    "all" | "member" | "organizer"
  >("all");
  const [memberSearch, setMemberSearch] = useState("");
  const [debouncedMemberSearch, setDebouncedMemberSearch] = useState("");
  const [memberPage, setMemberPage] = useState(1);
  const [members, setMembers] = useState<ClubMemberDto[]>([]);
  const [memberTotal, setMemberTotal] = useState(0);
  const [memberTotalPages, setMemberTotalPages] = useState(1);
  const [loadedMembersKey, setLoadedMembersKey] = useState("");
  const [rosterTick, setRosterTick] = useState(0);

  const membersRequestKey = `${club.id}|${memberRoleFilter}|${debouncedMemberSearch}|${memberPage}|${rosterTick}`;
  const membersLoading =
    activeTab === "members" && loadedMembersKey !== membersRequestKey;

  // Add Student modal state
  const [addOpen, setAddOpen] = useState(false);
  const [candidateQuery, setCandidateQuery] = useState("");
  const [candidates, setCandidates] = useState<ClubCandidateUserDto[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [selectedCandidate, setSelectedCandidate] =
    useState<ClubCandidateUserDto | null>(null);
  const [newMemberTitle, setNewMemberTitle] = useState("");
  const [newMemberNotes, setNewMemberNotes] = useState("");
  const [memberActionBusy, setMemberActionBusy] = useState(false);
  const [memberModalError, setMemberModalError] = useState<string | null>(null);

  // Edit/Remove Member modal state
  const [editMemberTarget, setEditMemberTarget] =
    useState<ClubMemberDto | null>(null);
  const [editMemberTitle, setEditMemberTitle] = useState("");
  const [editMemberNotes, setEditMemberNotes] = useState("");
  const [removeMemberTarget, setRemoveMemberTarget] =
    useState<ClubMemberDto | null>(null);

  // Notifications tab state
  const [clubEvents, setClubEvents] = useState<OrganizerEventDto[]>([]);
  const [notifEventId, setNotifEventId] = useState(initialEventId);
  const [audiences, setAudiences] = useState<ClubAnnouncementAudience[]>([
    "members",
    "subscribers",
  ]);
  const [notifSubject, setNotifSubject] = useState("");
  const [notifMessage, setNotifMessage] = useState("");
  const [previewCount, setPreviewCount] = useState<number | null>(null);
  const [notifSending, setNotifSending] = useState(false);
  const [history, setHistory] = useState<ClubAnnouncementDto[]>([]);
  const [loadedHistoryKey, setLoadedHistoryKey] = useState("");
  const [historyTick, setHistoryTick] = useState(0);

  const historyRequestKey = `${club.id}|${historyTick}`;
  const historyLoading =
    activeTab === "notifications" && loadedHistoryKey !== historyRequestKey;

  // Club Profile tab state
  const [profileName, setProfileName] = useState(club.name);
  const [profileCategory, setProfileCategory] = useState(club.category ?? "");
  const [profileDescription, setProfileDescription] = useState(
    club.description ?? "",
  );
  const [profileLogoUrl, setProfileLogoUrl] = useState(club.logoUrl ?? "");
  const [profileWebsiteUrl, setProfileWebsiteUrl] = useState(
    club.websiteUrl ?? "",
  );
  const [profileContactEmail, setProfileContactEmail] = useState(
    club.contactEmail ?? "",
  );
  const [profileFeedSource, setProfileFeedSource] = useState(
    club.feedSource ?? "",
  );
  const [profileSaving, setProfileSaving] = useState(false);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [profileFieldErrors, setProfileFieldErrors] = useState<
    Record<string, string>
  >({});
  const logoInputRef = useRef<HTMLInputElement>(null);

  const isSuspended = club.status === "suspended";
  const isVerified = club.status === "verified";

  const setTab = useCallback(
    (next: ClubTab) => {
      const sp = new URLSearchParams(searchParams.toString());
      if (next === "members") {
        sp.delete("tab");
      } else {
        sp.set("tab", next);
      }
      const q = sp.toString();
      router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  // Debounce member roster search
  useEffect(() => {
    const h = window.setTimeout(() => {
      setDebouncedMemberSearch(memberSearch.trim());
      setMemberPage(1);
    }, 180);
    return () => window.clearTimeout(h);
  }, [memberSearch]);

  // Load member roster
  useEffect(() => {
    if (activeTab !== "members") return;
    const controller = new AbortController();
    const q = new URLSearchParams();
    if (memberRoleFilter !== "all") q.set("role", memberRoleFilter);
    if (debouncedMemberSearch) q.set("search", debouncedMemberSearch);
    q.set("page", String(memberPage));
    q.set("limit", "15");

    fetch(`/api/organizer/clubs/${club.id}/members?${q.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.error?.message || "Failed to load members.");
        }
        return body;
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        setMembers(body.data ?? []);
        setMemberTotal(body.meta?.total ?? 0);
        setMemberTotalPages(body.meta?.totalPages ?? 1);
        setLoadedMembersKey(membersRequestKey);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setErrorMessage(
            err instanceof Error ? err.message : "Failed to load members.",
          );
          setLoadedMembersKey(membersRequestKey);
        }
      });

    return () => controller.abort();
  }, [
    activeTab,
    club.id,
    debouncedMemberSearch,
    memberPage,
    memberRoleFilter,
    membersRequestKey,
  ]);

  // Search student candidates when Add Student modal is open
  useEffect(() => {
    if (!addOpen) return;
    const trimmed = candidateQuery.trim();
    if (!trimmed) {
      return;
    }
    const controller = new AbortController();
    const h = window.setTimeout(() => {
      setCandidatesLoading(true);
      fetch(
        `/api/organizer/clubs/${club.id}/member-candidates?q=${encodeURIComponent(trimmed)}`,
        { signal: controller.signal, cache: "no-store" },
      )
        .then((res) => (res.ok ? res.json() : null))
        .then((body) => {
          if (!controller.signal.aborted) {
            setCandidates((body?.data ?? []) as ClubCandidateUserDto[]);
          }
        })
        .catch(() => undefined)
        .finally(() => {
          if (!controller.signal.aborted) setCandidatesLoading(false);
        });
    }, 200);

    return () => {
      window.clearTimeout(h);
      controller.abort();
    };
  }, [addOpen, candidateQuery, club.id]);

  // Load club events + notification history when Notifications tab is active
  useEffect(() => {
    if (activeTab !== "notifications") return;
    const controller = new AbortController();

    Promise.all([
      fetch(`/api/organizer/events?clubId=${club.id}&limit=50`, {
        signal: controller.signal,
        cache: "no-store",
      }).then((r) => (r.ok ? r.json() : null)),
      fetch(`/api/organizer/clubs/${club.id}/notifications?limit=15`, {
        signal: controller.signal,
        cache: "no-store",
      }).then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([evBody, histBody]) => {
        if (controller.signal.aborted) return;
        if (evBody?.data) {
          const loadedEvents = evBody.data as OrganizerEventDto[];
          setClubEvents(loadedEvents);
          if (initialEventId) {
            const matched = loadedEvents.find((ev) => ev.id === initialEventId);
            if (matched) {
              setNotifSubject((prev) => prev || `Update: ${matched.title}`);
            }
          }
        }
        if (histBody?.data) setHistory(histBody.data as ClubAnnouncementDto[]);
        setLoadedHistoryKey(historyRequestKey);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setLoadedHistoryKey(historyRequestKey);
        }
      });

    return () => controller.abort();
  }, [activeTab, club.id, historyRequestKey, initialEventId]);

  // Live preview of recipient count
  const effectiveAudiences = notifEventId
    ? audiences
    : audiences.filter((a) => a !== "registrants");
  const effectiveAudiencesKey = effectiveAudiences.join(",");
  const effectivePreviewCount =
    effectiveAudiences.length === 0 ? 0 : previewCount;

  useEffect(() => {
    if (activeTab !== "notifications" || !effectiveAudiencesKey) return;
    const controller = new AbortController();

    const q = new URLSearchParams({
      preview: "1",
      audiences: effectiveAudiencesKey,
    });
    if (notifEventId) q.set("eventId", notifEventId);

    fetch(`/api/organizer/clubs/${club.id}/notifications?${q.toString()}`, {
      signal: controller.signal,
      cache: "no-store",
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((body) => {
        if (
          !controller.signal.aborted &&
          typeof body?.recipientCount === "number"
        ) {
          setPreviewCount(body.recipientCount);
        }
      })
      .catch(() => undefined);

    return () => controller.abort();
  }, [activeTab, club.id, effectiveAudiencesKey, notifEventId, rosterTick]);

  const handleAddStudent = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedCandidate) return;
    setMemberActionBusy(true);
    setMemberModalError(null);
    try {
      const res = await fetch(`/api/organizer/clubs/${club.id}/members`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedCandidate.id,
          memberTitle: newMemberTitle.trim() || null,
          notes: newMemberNotes.trim() || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setMemberModalError(
          body?.error?.message || "Unable to add student to club.",
        );
        return;
      }
      setAddOpen(false);
      setSelectedCandidate(null);
      setCandidateQuery("");
      setNewMemberTitle("");
      setNewMemberNotes("");
      setStatusMessage(
        `Added ${selectedCandidate.fullName} to ${club.name} and sent welcome notification.`,
      );
      setClub((prev) => ({ ...prev, memberCount: prev.memberCount + 1 }));
      setRosterTick((t) => t + 1);
    } finally {
      setMemberActionBusy(false);
    }
  };

  const handleEditMember = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editMemberTarget) return;
    setMemberActionBusy(true);
    setMemberModalError(null);
    try {
      const res = await fetch(
        `/api/organizer/clubs/${club.id}/members/${editMemberTarget.membershipId}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            memberTitle: editMemberTitle.trim() || null,
            notes: editMemberNotes.trim() || null,
          }),
        },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setMemberModalError(
          body?.error?.message || "Unable to update member details.",
        );
        return;
      }
      setEditMemberTarget(null);
      setStatusMessage(`Updated roster entry for ${editMemberTarget.fullName}.`);
      setRosterTick((t) => t + 1);
    } finally {
      setMemberActionBusy(false);
    }
  };

  const handleRemoveMember = async () => {
    if (!removeMemberTarget) return;
    setMemberActionBusy(true);
    setMemberModalError(null);
    try {
      const res = await fetch(
        `/api/organizer/clubs/${club.id}/members/${removeMemberTarget.membershipId}`,
        { method: "DELETE" },
      );
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setMemberModalError(
          body?.error?.message || "Unable to remove member.",
        );
        return;
      }
      const removedName = removeMemberTarget.fullName;
      setRemoveMemberTarget(null);
      setStatusMessage(`Removed ${removedName} from ${club.name}.`);
      setClub((prev) => ({
        ...prev,
        memberCount: Math.max(0, prev.memberCount - 1),
      }));
      setRosterTick((t) => t + 1);
    } finally {
      setMemberActionBusy(false);
    }
  };

  const toggleAudience = (key: ClubAnnouncementAudience) => {
    setAudiences((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key],
    );
  };

  const handleSendNotification = async (event: React.FormEvent) => {
    event.preventDefault();
    setNotifSending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const activeAudiences = notifEventId
      ? audiences
      : audiences.filter((a) => a !== "registrants");
    try {
      const res = await fetch(`/api/organizer/clubs/${club.id}/notifications`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subject: notifSubject,
          message: notifMessage,
          audiences: activeAudiences,
          eventId: notifEventId || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMessage(
          body?.error?.message || "Unable to send club notification.",
        );
        return;
      }
      const delivery = body?.emailDelivery;
      setNotifSubject("");
      setNotifMessage("");
      setStatusMessage(
        `Notification dispatched to ${delivery?.recipientCount ?? 0} recipient(s) (${delivery?.sentCount ?? 0} SMTP sent, ${delivery?.loggedCount ?? 0} logged).`,
      );
      setHistoryTick((t) => t + 1);
    } finally {
      setNotifSending(false);
    }
  };

  const handleLogoUpload = async (file: File) => {
    setUploadingLogo(true);
    setErrorMessage(null);
    try {
      const fd = new FormData();
      fd.set("purpose", "club_logo");
      fd.set("file", file);
      const res = await fetch("/api/media/upload", { method: "POST", body: fd });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMessage(body?.error?.message || "Logo upload failed.");
        return;
      }
      setProfileLogoUrl(body.data.url);
    } finally {
      setUploadingLogo(false);
    }
  };

  const handleSaveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileSaving(true);
    setErrorMessage(null);
    setProfileFieldErrors({});
    try {
      const res = await fetch(`/api/organizer/clubs/${club.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: profileName,
          category: profileCategory || null,
          description: profileDescription || null,
          logoUrl: profileLogoUrl || null,
          websiteUrl: profileWebsiteUrl || null,
          contactEmail: profileContactEmail || null,
          feedSource: profileFeedSource || null,
        }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        setErrorMessage(body?.error?.message || "Unable to update club profile.");
        setProfileFieldErrors(body?.error?.fieldErrors ?? {});
        return;
      }
      setClub(body.data as OrganizerClubDto);
      setStatusMessage("Saved club profile changes.");
    } finally {
      setProfileSaving(false);
    }
  };

  const clubStatusBadge =
    club.status === "verified" ? (
      <StatusBadge tone="happening" shape="label">
        Verified
      </StatusBadge>
    ) : club.status === "pending" ? (
      <StatusBadge tone="draft" shape="label">
        Pending Approval
      </StatusBadge>
    ) : (
      <StatusBadge tone="cancelled" shape="label">
        Suspended
      </StatusBadge>
    );

  return (
    <main className={styles.main}>
      <Link className={styles.backLink} href="/organizer?section=clubs">
        ← Back to My Clubs
      </Link>

      <section className={styles.card}>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-4 min-w-0">
            <div className="h-14 w-14 shrink-0 rounded-full border border-[#d8dce2] bg-[#eef3fa] text-[#003f88] text-base font-bold grid place-items-center overflow-hidden">
              {club.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={club.logoUrl}
                  alt={`${club.name} logo`}
                  className="h-full w-full object-cover"
                />
              ) : (
                getClubInitials(club.name)
              )}
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className={styles.title}>{club.name}</h1>
                {clubStatusBadge}
              </div>
              <p className={styles.subtitle}>
                /{club.slug}
                {club.category ? ` · ${club.category}` : ""} ·{" "}
                <span className="tabular-nums">
                  {club.memberCount} members · {club.subscriberCount} followers
                  · {club.publishedEventCount} published events
                </span>
              </p>
            </div>
          </div>

          <div className={styles.headerActions}>
            {isVerified && (
              <Link href={`/clubs/${club.slug}`} className={styles.button}>
                View Public Page ↗
              </Link>
            )}
            {!isSuspended && (
              <Link
                href={`/organizer/events/new?clubId=${club.id}`}
                className={`${styles.button} ${styles.primaryButton}`}
              >
                + Create Event
              </Link>
            )}
          </div>
        </div>
      </section>

      {isSuspended && (
        <div role="alert" className={styles.errorBanner}>
          <span>
            <strong>Club suspended:</strong>{" "}
            {club.statusReason ||
              "This club has been suspended by an administrator. Roster edits, event creation, and club notifications are disabled until reactivated."}
          </span>
        </div>
      )}

      {club.status === "pending" && (
        <div role="status" className={styles.warningBanner}>
          <span>
            <strong>Pending verification:</strong> An administrator is reviewing
            this club. You can prepare your student roster and profile now;
            public visibility and club-wide notifications unlock once verified.
          </span>
        </div>
      )}

      {statusMessage && (
        <div role="status" className={styles.statusBanner}>
          <span>{statusMessage}</span>
          <button
            type="button"
            className={`${styles.button} ${styles.smallButton}`}
            onClick={() => setStatusMessage(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMessage && (
        <div role="alert" className={styles.errorBanner}>
          <span>{errorMessage}</span>
          <button
            type="button"
            className={`${styles.button} ${styles.smallButton}`}
            onClick={() => setErrorMessage(null)}
          >
            Dismiss
          </button>
        </div>
      )}

      <div className={styles.tabs} role="tablist" aria-label="Club sections">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "members"}
          className={`${styles.tab} ${activeTab === "members" ? styles.tabActive : ""}`}
          onClick={() => setTab("members")}
        >
          Members Roster ({club.memberCount + club.organizerCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "notifications"}
          className={`${styles.tab} ${activeTab === "notifications" ? styles.tabActive : ""}`}
          onClick={() => setTab("notifications")}
        >
          Notify Club
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "profile"}
          className={`${styles.tab} ${activeTab === "profile" ? styles.tabActive : ""}`}
          onClick={() => setTab("profile")}
        >
          Club Profile
        </button>
      </div>

      {activeTab === "members" && (
        <section className={styles.card}>
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["all", "All"],
                  ["member", "Student Members"],
                  ["organizer", "Organizers"],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  className={`${styles.button} ${styles.smallButton} ${
                    memberRoleFilter === val ? styles.primaryButton : ""
                  }`}
                  onClick={() => {
                    setMemberRoleFilter(val);
                    setMemberPage(1);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap gap-2">
              <a
                href={`/api/organizer/clubs/${club.id}/members?format=csv${
                  debouncedMemberSearch
                    ? `&search=${encodeURIComponent(debouncedMemberSearch)}`
                    : ""
                }`}
                className={`${styles.button} ${styles.smallButton}`}
              >
                Export CSV
              </a>
              <button
                type="button"
                className={`${styles.button} ${styles.smallButton} ${styles.primaryButton}`}
                disabled={isSuspended}
                onClick={() => {
                  setMemberModalError(null);
                  setSelectedCandidate(null);
                  setCandidateQuery("");
                  setNewMemberTitle("");
                  setNewMemberNotes("");
                  setAddOpen(true);
                }}
              >
                + Add Student
              </button>
            </div>
          </div>

          <div className={`${styles.field} mb-4`} style={{ maxWidth: 420 }}>
            <label htmlFor="roster-search" className={styles.fieldLabel}>
              Search by name, email, student ID, or title
            </label>
            <input
              id="roster-search"
              type="search"
              className={styles.input}
              placeholder="Search student name, email, or MSSV..."
              value={memberSearch}
              onChange={(e) => setMemberSearch(e.currentTarget.value)}
            />
          </div>

          {membersLoading && members.length === 0 ? (
            <p role="status" className="py-8 text-center text-sm text-[#505965]">
              Loading club roster…
            </p>
          ) : members.length === 0 ? (
            <div className={styles.emptyState}>
              <p className="m-0 font-semibold text-[#1f2328]">
                No members match your filter
              </p>
              <p className="m-0 text-sm">
                Add students to your club roster so they receive club alerts and
                event invitations.
              </p>
            </div>
          ) : (
            <>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Student</th>
                      <th>Student ID &amp; Faculty</th>
                      <th>Club Role &amp; Title</th>
                      <th>Joined</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((m) => (
                      <tr key={m.membershipId}>
                        <td>
                          <div className="font-bold text-[#1f2328]">
                            {m.fullName}
                          </div>
                          <div className="text-xs text-[#505965]">{m.email}</div>
                        </td>
                        <td className="text-xs text-[#505965]">
                          <div className="font-semibold text-[#1f2328] tabular-nums">
                            {m.studentId || "—"}
                          </div>
                          <div>{m.faculty || "No faculty"}</div>
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <StatusBadge
                              tone={
                                m.clubRole === "organizer"
                                  ? "happening"
                                  : "draft"
                              }
                              shape="label"
                            >
                              {m.clubRole === "organizer"
                                ? "Organizer"
                                : "Member"}
                            </StatusBadge>
                            {m.memberTitle && (
                              <span className="rounded-full bg-[#eef3fa] px-2 py-0.5 text-xs font-semibold text-[#003f88]">
                                {m.memberTitle}
                              </span>
                            )}
                          </div>
                          {m.notes && (
                            <div className="mt-1 text-xs text-[#505965]">
                              {m.notes}
                            </div>
                          )}
                        </td>
                        <td className="text-xs text-[#505965]">
                          {formatEventDateFull(m.grantedAt)}
                        </td>
                        <td>
                          {m.clubRole === "member" ? (
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                className={`${styles.button} ${styles.smallButton}`}
                                disabled={isSuspended}
                                onClick={() => {
                                  setMemberModalError(null);
                                  setEditMemberTarget(m);
                                  setEditMemberTitle(m.memberTitle ?? "");
                                  setEditMemberNotes(m.notes ?? "");
                                }}
                              >
                                Edit Title
                              </button>
                              <button
                                type="button"
                                className={`${styles.button} ${styles.smallButton} ${styles.dangerOutlineButton}`}
                                disabled={isSuspended}
                                onClick={() => {
                                  setMemberModalError(null);
                                  setRemoveMemberTarget(m);
                                }}
                              >
                                Remove
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs text-[#505965]">
                              Admin-managed
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className={styles.mobileList}>
                {members.map((m) => (
                  <article key={m.membershipId} className={styles.mobileCard}>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-bold text-[#1f2328]">
                          {m.fullName}
                        </div>
                        <div className="text-xs text-[#505965]">{m.email}</div>
                      </div>
                      <StatusBadge
                        tone={
                          m.clubRole === "organizer"
                            ? "happening"
                            : "draft"
                        }
                        shape="label"
                      >
                        {m.clubRole === "organizer" ? "Organizer" : "Member"}
                      </StatusBadge>
                    </div>
                    <div className="text-xs text-[#505965]">
                      Student ID: {m.studentId || "—"}
                      {m.memberTitle ? ` · ${m.memberTitle}` : ""}
                    </div>
                    {m.clubRole === "member" && (
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          className={`${styles.button} ${styles.smallButton}`}
                          disabled={isSuspended}
                          onClick={() => {
                            setMemberModalError(null);
                            setEditMemberTarget(m);
                            setEditMemberTitle(m.memberTitle ?? "");
                            setEditMemberNotes(m.notes ?? "");
                          }}
                        >
                          Edit Title
                        </button>
                        <button
                          type="button"
                          className={`${styles.button} ${styles.smallButton} ${styles.dangerOutlineButton}`}
                          disabled={isSuspended}
                          onClick={() => {
                            setMemberModalError(null);
                            setRemoveMemberTarget(m);
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </article>
                ))}
              </div>

              <div className={styles.pagination}>
                <span>
                  Page {memberPage} of {Math.max(memberTotalPages, 1)} (
                  {memberTotal} entries)
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className={`${styles.button} ${styles.smallButton}`}
                    disabled={memberPage <= 1 || membersLoading}
                    onClick={() => setMemberPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    className={`${styles.button} ${styles.smallButton}`}
                    disabled={memberPage >= memberTotalPages || membersLoading}
                    onClick={() => setMemberPage((p) => p + 1)}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      )}

      {activeTab === "notifications" && (
        <div className="grid gap-5">
          <section className={styles.card}>
            <h2 className={styles.sectionTitle}>
              Send Club or Event Notification
            </h2>
            <p className={styles.sectionDesc}>
              Deliver email and in-app bell alerts to club members, club
              followers, or students registered for a specific event.
            </p>

            {!isVerified ? (
              <div className={`${styles.warningBanner} mt-4`}>
                <span>
                  {isSuspended
                    ? "Suspended clubs cannot send notifications until reactivated."
                    : "Pending clubs cannot send notifications until verified by an administrator."}
                </span>
              </div>
            ) : (
              <form
                onSubmit={(e) => void handleSendNotification(e)}
                className="grid gap-4 mt-4"
              >
                <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                  <div className={styles.field}>
                    <label htmlFor="notif-event" className={styles.fieldLabel}>
                      Link an event (optional)
                    </label>
                    <select
                      id="notif-event"
                      className={styles.select}
                      value={notifEventId}
                      disabled={notifSending}
                      onChange={(e) => {
                        const nextId = e.currentTarget.value;
                        setNotifEventId(nextId);
                        if (nextId && !notifSubject.trim()) {
                          const matched = clubEvents.find(
                            (ev) => ev.id === nextId,
                          );
                          if (matched) {
                            setNotifSubject(`Update: ${matched.title}`);
                          }
                        }
                      }}
                    >
                      <option value="">General club announcement</option>
                      {clubEvents
                        .filter((ev) => ev.publicationStatus !== "cancelled")
                        .map((ev) => (
                          <option key={ev.id} value={ev.id}>
                            {ev.title} ({formatEventDateFull(ev.startAt)})
                          </option>
                        ))}
                    </select>
                  </div>

                  <div className={styles.field}>
                    <span className={styles.fieldLabel}>
                      <span>Audience</span>
                      <span className="rounded-full bg-[#eef3fa] px-2.5 py-0.5 text-xs font-bold text-[#003f88] tabular-nums">
                        {effectivePreviewCount === null
                          ? "Calculating..."
                          : `${effectivePreviewCount} deduplicated recipient${effectivePreviewCount === 1 ? "" : "s"}`}
                      </span>
                    </span>
                    <div className="flex flex-wrap gap-3 pt-1">
                      <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={audiences.includes("members")}
                          onChange={() => toggleAudience("members")}
                        />
                        Club Members
                      </label>
                      <label className="flex items-center gap-2 text-sm font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={audiences.includes("subscribers")}
                          onChange={() => toggleAudience("subscribers")}
                        />
                        Club Followers
                      </label>
                      <label
                        className={`flex items-center gap-2 text-sm font-semibold ${
                          notifEventId
                            ? "cursor-pointer"
                            : "opacity-50 cursor-not-allowed"
                        }`}
                      >
                        <input
                          type="checkbox"
                          disabled={!notifEventId}
                          checked={
                            Boolean(notifEventId) &&
                            audiences.includes("registrants")
                          }
                          onChange={() => toggleAudience("registrants")}
                        />
                        Event Registrants
                      </label>
                    </div>
                  </div>
                </div>

                <div className={styles.field}>
                  <label htmlFor="notif-subject" className={styles.fieldLabel}>
                    <span>
                      Subject <span className={styles.requiredMark}>*</span>
                    </span>
                    <span className={styles.hint}>
                      {notifSubject.trim().length} / 160
                    </span>
                  </label>
                  <input
                    id="notif-subject"
                    type="text"
                    className={styles.input}
                    required
                    maxLength={160}
                    value={notifSubject}
                    disabled={notifSending}
                    placeholder="e.g. Reminder: Room changed to Hall I for tomorrow's workshop"
                    onChange={(e) => setNotifSubject(e.currentTarget.value)}
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="notif-message" className={styles.fieldLabel}>
                    <span>
                      Message <span className={styles.requiredMark}>*</span>
                    </span>
                    <span className={styles.hint}>
                      {notifMessage.trim().length} / 2000
                    </span>
                  </label>
                  <textarea
                    id="notif-message"
                    className={styles.textarea}
                    required
                    maxLength={2000}
                    value={notifMessage}
                    disabled={notifSending}
                    placeholder="Write the announcement or event reminder details..."
                    onChange={(e) => setNotifMessage(e.currentTarget.value)}
                  />
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    className={`${styles.button} ${styles.primaryButton}`}
                    disabled={
                      notifSending ||
                      !notifSubject.trim() ||
                      !notifMessage.trim() ||
                      (notifEventId
                        ? audiences.length === 0
                        : audiences.filter((a) => a !== "registrants")
                            .length === 0)
                    }
                  >
                    {notifSending
                      ? "Sending..."
                      : `Send Notification (${effectivePreviewCount ?? 0})`}
                  </button>
                </div>
              </form>
            )}
          </section>

          <section className={styles.card}>
            <h2 className={styles.sectionTitle}>Dispatch History</h2>
            <p className={styles.sectionDesc}>
              Past announcements sent from {club.name}.
            </p>

            {historyLoading && history.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#505965]">
                Loading dispatch history…
              </p>
            ) : history.length === 0 ? (
              <p className="py-6 text-center text-sm text-[#505965]">
                No manual announcements sent yet.
              </p>
            ) : (
              <div className={`${styles.tableWrap} mt-4`}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th>Sent</th>
                      <th>Subject &amp; Event</th>
                      <th>Audience</th>
                      <th>Recipients</th>
                      <th>Sender</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((item) => (
                      <tr key={item.id}>
                        <td className="text-xs text-[#505965] whitespace-nowrap">
                          {formatEventDateFull(item.createdAt)}
                        </td>
                        <td>
                          <div className="font-bold text-[#1f2328]">
                            {item.subject}
                          </div>
                          {item.eventTitle && (
                            <div className="text-xs text-[#003f88]">
                              Event: {item.eventTitle}
                            </div>
                          )}
                        </td>
                        <td className="text-xs text-[#505965]">
                          {item.audience.join(", ")}
                        </td>
                        <td className="text-xs tabular-nums text-[#505965]">
                          <strong className="text-[#1f2328]">
                            {item.recipientCount}
                          </strong>{" "}
                          total ({item.emailsSent} sent, {item.emailsLogged}{" "}
                          logged)
                        </td>
                        <td className="text-xs text-[#505965]">
                          {item.senderNameSnapshot}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {activeTab === "profile" && (
        <section className={styles.card}>
          <h2 className={styles.sectionTitle}>Club Profile Settings</h2>
          <p className={styles.sectionDesc}>
            Keep your public club directory listing, contact details, and logo
            up to date.
          </p>

          <form
            onSubmit={(e) => void handleSaveProfile(e)}
            className="grid gap-4 mt-4"
            style={{ maxWidth: 720 }}
          >
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className={styles.field}>
                <label htmlFor="prof-name" className={styles.fieldLabel}>
                  <span>
                    Club name <span className={styles.requiredMark}>*</span>
                  </span>
                </label>
                <input
                  id="prof-name"
                  type="text"
                  className={styles.input}
                  required
                  value={profileName}
                  disabled={profileSaving || isSuspended}
                  onChange={(e) => setProfileName(e.currentTarget.value)}
                />
                {profileFieldErrors.name && (
                  <p className={styles.fieldError}>{profileFieldErrors.name}</p>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor="prof-category" className={styles.fieldLabel}>
                  Category
                </label>
                <select
                  id="prof-category"
                  className={styles.select}
                  value={profileCategory}
                  disabled={profileSaving || isSuspended}
                  onChange={(e) => setProfileCategory(e.currentTarget.value)}
                >
                  <option value="">Select category</option>
                  {CLUB_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className={styles.field}>
              <label htmlFor="prof-desc" className={styles.fieldLabel}>
                Description
              </label>
              <textarea
                id="prof-desc"
                className={styles.textarea}
                maxLength={2000}
                value={profileDescription}
                disabled={profileSaving || isSuspended}
                onChange={(e) => setProfileDescription(e.currentTarget.value)}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className={styles.field}>
                <label htmlFor="prof-email" className={styles.fieldLabel}>
                  Contact email
                </label>
                <input
                  id="prof-email"
                  type="email"
                  className={styles.input}
                  value={profileContactEmail}
                  disabled={profileSaving || isSuspended}
                  onChange={(e) => setProfileContactEmail(e.currentTarget.value)}
                />
                {profileFieldErrors.contactEmail && (
                  <p className={styles.fieldError}>
                    {profileFieldErrors.contactEmail}
                  </p>
                )}
              </div>

              <div className={styles.field}>
                <label htmlFor="prof-website" className={styles.fieldLabel}>
                  Website URL
                </label>
                <input
                  id="prof-website"
                  type="url"
                  className={styles.input}
                  value={profileWebsiteUrl}
                  disabled={profileSaving || isSuspended}
                  onChange={(e) => setProfileWebsiteUrl(e.currentTarget.value)}
                />
                {profileFieldErrors.websiteUrl && (
                  <p className={styles.fieldError}>
                    {profileFieldErrors.websiteUrl}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className={styles.field}>
                <label htmlFor="prof-social" className={styles.fieldLabel}>
                  Facebook / Social URL
                </label>
                <input
                  id="prof-social"
                  type="url"
                  className={styles.input}
                  value={profileFeedSource}
                  disabled={profileSaving || isSuspended}
                  onChange={(e) => setProfileFeedSource(e.currentTarget.value)}
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="prof-logo" className={styles.fieldLabel}>
                  Club logo URL or upload
                </label>
                <div className="flex gap-2">
                  <input
                    id="prof-logo"
                    type="text"
                    className={styles.input}
                    value={profileLogoUrl}
                    disabled={profileSaving || isSuspended}
                    onChange={(e) => setProfileLogoUrl(e.currentTarget.value)}
                  />
                  <input
                    ref={logoInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.currentTarget.files?.[0];
                      if (file) void handleLogoUpload(file);
                      e.currentTarget.value = "";
                    }}
                  />
                  <button
                    type="button"
                    className={styles.button}
                    disabled={profileSaving || uploadingLogo || isSuspended}
                    onClick={() => logoInputRef.current?.click()}
                  >
                    {uploadingLogo ? "Uploading..." : "Upload"}
                  </button>
                </div>
              </div>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                className={`${styles.button} ${styles.primaryButton}`}
                disabled={profileSaving || uploadingLogo || isSuspended}
              >
                {profileSaving ? "Saving..." : "Save Club Profile"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Add Student Dialog */}
      {addOpen && (
        <div
          className={styles.backdrop}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !memberActionBusy) {
              setAddOpen(false);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-student-title"
            className={styles.dialog}
          >
            <h2 id="add-student-title" className={styles.dialogTitle}>
              Add Student to {club.name}
            </h2>

            {memberModalError && (
              <div role="alert" className={styles.errorBanner}>
                <span>{memberModalError}</span>
              </div>
            )}

            <form
              onSubmit={(e) => void handleAddStudent(e)}
              className="grid gap-3.5"
            >
              <div className={styles.field}>
                <label htmlFor="add-student-search" className={styles.fieldLabel}>
                  Search student by name, email, or student ID
                </label>
                <input
                  id="add-student-search"
                  type="search"
                  className={styles.input}
                  placeholder="Type name, email, or MSSV..."
                  value={candidateQuery}
                  onChange={(e) => {
                    const val = e.currentTarget.value;
                    setCandidateQuery(val);
                    if (!val.trim()) setCandidates([]);
                  }}
                />
              </div>

              {candidatesLoading && (
                <p className="m-0 text-xs text-[#505965]">
                  Searching accounts…
                </p>
              )}

              {candidates.length > 0 && (
                <div className="max-h-48 overflow-y-auto rounded-lg border border-[#d8dce2] p-1.5 grid gap-1">
                  {candidates.map((c) => {
                    const alreadyInClub = Boolean(c.existingClubRole);
                    const isSelected = selectedCandidate?.id === c.id;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        disabled={alreadyInClub}
                        className={`flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs border ${
                          isSelected
                            ? "border-[#003f88] bg-[#eef3fa]"
                            : "border-transparent hover:bg-[#f6f8fa]"
                        } ${alreadyInClub ? "opacity-55 cursor-not-allowed" : "cursor-pointer"}`}
                        onClick={() => setSelectedCandidate(c)}
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-[#1f2328]">
                            {c.fullName}{" "}
                            {c.studentId ? `(${c.studentId})` : ""}
                          </div>
                          <div className="text-[#505965] truncate">
                            {c.email}
                          </div>
                        </div>
                        <span className="font-bold text-[#003f88] shrink-0">
                          {alreadyInClub
                            ? `Already ${c.existingClubRole}`
                            : isSelected
                              ? "Selected"
                              : "Select"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}

              <div className={styles.field}>
                <label htmlFor="add-student-title-input" className={styles.fieldLabel}>
                  Title / Committee Role (optional)
                </label>
                <input
                  id="add-student-title-input"
                  type="text"
                  className={styles.input}
                  maxLength={100}
                  value={newMemberTitle}
                  placeholder="e.g. Media Team, Logistics Member"
                  onChange={(e) => setNewMemberTitle(e.currentTarget.value)}
                />
              </div>

              <div className={styles.field}>
                <label htmlFor="add-student-notes" className={styles.fieldLabel}>
                  Internal Notes (optional)
                </label>
                <input
                  id="add-student-notes"
                  type="text"
                  className={styles.input}
                  maxLength={300}
                  value={newMemberNotes}
                  placeholder="e.g. Fall 2026 cohort"
                  onChange={(e) => setNewMemberNotes(e.currentTarget.value)}
                />
              </div>

              <div className={styles.dialogFooter}>
                <button
                  type="button"
                  className={styles.button}
                  disabled={memberActionBusy}
                  onClick={() => setAddOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`${styles.button} ${styles.primaryButton}`}
                  disabled={!selectedCandidate || memberActionBusy}
                >
                  {memberActionBusy ? "Adding..." : "Add to Roster"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Edit Member Dialog */}
      {editMemberTarget && (
        <div
          className={styles.backdrop}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !memberActionBusy) {
              setEditMemberTarget(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-member-title"
            className={styles.dialog}
          >
            <h2 id="edit-member-title" className={styles.dialogTitle}>
              Update Member: {editMemberTarget.fullName}
            </h2>

            {memberModalError && (
              <div role="alert" className={styles.errorBanner}>
                <span>{memberModalError}</span>
              </div>
            )}

            <form
              onSubmit={(e) => void handleEditMember(e)}
              className="grid gap-3.5"
            >
              <div className={styles.field}>
                <label htmlFor="edit-member-role-title" className={styles.fieldLabel}>
                  Title / Committee Role
                </label>
                <input
                  id="edit-member-role-title"
                  type="text"
                  className={styles.input}
                  maxLength={100}
                  value={editMemberTitle}
                  onChange={(e) => setEditMemberTitle(e.currentTarget.value)}
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="edit-member-notes" className={styles.fieldLabel}>
                  Internal Notes
                </label>
                <input
                  id="edit-member-notes"
                  type="text"
                  className={styles.input}
                  maxLength={300}
                  value={editMemberNotes}
                  onChange={(e) => setEditMemberNotes(e.currentTarget.value)}
                />
              </div>
              <div className={styles.dialogFooter}>
                <button
                  type="button"
                  className={styles.button}
                  disabled={memberActionBusy}
                  onClick={() => setEditMemberTarget(null)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className={`${styles.button} ${styles.primaryButton}`}
                  disabled={memberActionBusy}
                >
                  {memberActionBusy ? "Saving..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Remove Member Dialog */}
      {removeMemberTarget && (
        <div
          className={styles.backdrop}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !memberActionBusy) {
              setRemoveMemberTarget(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="remove-member-title"
            className={styles.dialog}
          >
            <h2 id="remove-member-title" className={styles.dialogTitle}>
              Remove {removeMemberTarget.fullName}?
            </h2>
            <p className={styles.dialogBody}>
              Removing <strong>{removeMemberTarget.fullName}</strong> removes
              them from {club.name}&apos;s member roster. Their Fomous student
              account remains active.
            </p>
            {memberModalError && (
              <div role="alert" className={styles.errorBanner}>
                <span>{memberModalError}</span>
              </div>
            )}
            <div className={styles.dialogFooter}>
              <button
                type="button"
                className={styles.button}
                disabled={memberActionBusy}
                onClick={() => setRemoveMemberTarget(null)}
              >
                Keep Member
              </button>
              <button
                type="button"
                className={`${styles.button} ${styles.dangerButton}`}
                disabled={memberActionBusy}
                onClick={() => void handleRemoveMember()}
              >
                {memberActionBusy ? "Removing..." : "Remove Member"}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

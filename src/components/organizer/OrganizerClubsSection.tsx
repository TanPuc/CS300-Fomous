"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ClubAuditLogDto, OrganizerClubDto } from "@/lib/clubs/types";
import { getClubInitials } from "@/lib/events/format";
import { StatusBadge } from "../shared/StatusBadge";
import ProposeClubDialog from "./ProposeClubDialog";
import styles from "./Organizer.module.css";

export default function OrganizerClubsSection({
  onStatusNotice,
  onClubsUpdated,
}: {
  onStatusNotice: (message: string) => void;
  onClubsUpdated?: () => void;
}) {
  const [clubs, setClubs] = useState<OrganizerClubDto[]>([]);
  const [notices, setNotices] = useState<ClubAuditLogDto[]>([]);
  const [loadedTick, setLoadedTick] = useState<number>(-1);
  const [error, setError] = useState<string | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);
  const [proposeOpen, setProposeOpen] = useState(false);

  const loading = loadedTick !== refreshTick;

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/organizer/clubs", {
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (res) => {
        const body = await res.json().catch(() => null);
        if (!res.ok) {
          throw new Error(body?.error?.message || "Failed to load clubs.");
        }
        return body;
      })
      .then((body) => {
        if (controller.signal.aborted) return;
        setClubs(body.data ?? []);
        setNotices(body.notices ?? []);
        setError(null);
        setLoadedTick(refreshTick);
      })
      .catch((err: unknown) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        if (!controller.signal.aborted) {
          setError(
            err instanceof Error ? err.message : "Failed to load clubs.",
          );
          setLoadedTick(refreshTick);
        }
      });

    return () => controller.abort();
  }, [refreshTick]);

  const renderClubStatus = (club: OrganizerClubDto) => {
    if (club.status === "verified") {
      return (
        <StatusBadge tone="happening" shape="label">
          Verified
        </StatusBadge>
      );
    }
    if (club.status === "pending") {
      return (
        <StatusBadge tone="draft" shape="label">
          Pending Approval
        </StatusBadge>
      );
    }
    return (
      <StatusBadge tone="cancelled" shape="label">
        Suspended
      </StatusBadge>
    );
  };

  return (
    <section className="grid gap-4">
      {notices.length > 0 && (
        <div
          role="region"
          aria-label="Club governance notices"
          className={styles.warningBanner}
        >
          <div className="grid gap-1">
            <strong>Club governance notices</strong>
            {notices.slice(0, 3).map((notice) => (
              <span key={notice.id} className="text-xs">
                <strong>{notice.clubNameSnapshot}</strong> was{" "}
                {notice.action === "suspended" ? "suspended" : "rejected"} by{" "}
                {notice.actorNameSnapshot}
                {notice.reason ? ` — "${notice.reason}"` : "."}
              </span>
            ))}
          </div>
        </div>
      )}

      <div className={styles.card}>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e6e8ec] pb-4 mb-4">
          <div>
            <h2 className={styles.sectionTitle}>Managed Clubs</h2>
            <p className={styles.sectionDesc}>
              Manage club member rosters, send targeted event announcements,
              update club profiles, or propose a new club.
            </p>
          </div>
          <button
            type="button"
            className={`${styles.button} ${styles.primaryButton}`}
            onClick={() => setProposeOpen(true)}
          >
            + Propose Club
          </button>
        </div>

        {error && (
          <div role="alert" className={styles.errorBanner}>
            <span>{error}</span>
            <button
              type="button"
              className={`${styles.button} ${styles.smallButton}`}
              onClick={() => setRefreshTick((t) => t + 1)}
            >
              Retry
            </button>
          </div>
        )}

        {loading && clubs.length === 0 ? (
          <p role="status" className="py-8 text-center text-sm text-[#505965]">
            Loading your clubs…
          </p>
        ) : clubs.length === 0 ? (
          <div className={styles.emptyState}>
            <p className="m-0 font-semibold text-[#1f2328]">
              No club memberships assigned yet
            </p>
            <p className="m-0 text-sm">
              Propose a new club for administrator approval, or ask a platform
              admin to assign you to an existing club.
            </p>
            <button
              type="button"
              className={`${styles.button} ${styles.primaryButton}`}
              onClick={() => setProposeOpen(true)}
            >
              + Propose Club
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {clubs.map((club) => (
              <article
                key={club.id}
                className="rounded-xl border border-[#d8dce2] bg-white p-4 grid gap-3 content-between"
              >
                <div className="grid gap-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="h-12 w-12 shrink-0 rounded-full border border-[#d8dce2] bg-[#eef3fa] text-[#003f88] text-sm font-bold grid place-items-center overflow-hidden">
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
                        <Link
                          href={`/organizer/clubs/${club.id}`}
                          className="font-bold text-base text-[#1f2328] hover:underline block truncate"
                        >
                          {club.name}
                        </Link>
                        <div className="text-xs text-[#505965] truncate">
                          /{club.slug}
                          {club.category ? ` · ${club.category}` : ""}
                        </div>
                      </div>
                    </div>
                    {renderClubStatus(club)}
                  </div>

                  {club.status === "suspended" && (
                    <div className="rounded-lg border border-[#f2b8b5] bg-[#fdecea] px-3 py-2 text-xs text-[#911c13]">
                      <strong>Suspended:</strong>{" "}
                      {club.statusReason ||
                        "Events and notifications are paused until an administrator reactivates this club."}
                    </div>
                  )}

                  {club.status === "pending" && (
                    <div className="rounded-lg border border-[#fcd34d] bg-[#fffbeb] px-3 py-2 text-xs text-[#92400e]">
                      Awaiting administrator verification. You can prepare your
                      student roster and profile, and publish events once
                      approved.
                    </div>
                  )}

                  <div className="flex flex-wrap gap-4 text-xs text-[#505965] tabular-nums">
                    <span>
                      <strong className="text-[#1f2328]">
                        {club.memberCount}
                      </strong>{" "}
                      members
                    </span>
                    <span>
                      <strong className="text-[#1f2328]">
                        {club.subscriberCount}
                      </strong>{" "}
                      followers
                    </span>
                    <span>
                      <strong className="text-[#1f2328]">
                        {club.publishedEventCount}
                      </strong>{" "}
                      published events
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-[#eceff3]">
                  <Link
                    href={`/organizer/clubs/${club.id}?tab=members`}
                    className={`${styles.button} ${styles.smallButton} ${styles.primaryButton}`}
                  >
                    Manage Roster
                  </Link>
                  <Link
                    href={`/organizer/clubs/${club.id}?tab=notifications`}
                    className={`${styles.button} ${styles.smallButton}`}
                  >
                    Notify Club
                  </Link>
                  <Link
                    href={`/organizer/clubs/${club.id}?tab=profile`}
                    className={`${styles.button} ${styles.smallButton}`}
                  >
                    Edit Profile
                  </Link>
                  {club.status === "verified" && (
                    <Link
                      href={`/clubs/${club.slug}`}
                      className={`${styles.button} ${styles.smallButton}`}
                    >
                      Public Page ↗
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>

      <ProposeClubDialog
        isOpen={proposeOpen}
        onClose={() => setProposeOpen(false)}
        onProposed={(club) => {
          setProposeOpen(false);
          onStatusNotice(
            `Submitted "${club.name}" for administrator verification.`,
          );
          setRefreshTick((t) => t + 1);
          onClubsUpdated?.();
        }}
      />
    </section>
  );
}

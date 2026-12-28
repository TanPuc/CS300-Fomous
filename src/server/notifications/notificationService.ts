import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";
import {
  clubMemberships,
  createClubAnnouncement,
  createNotifications,
  eventRegistrations,
  findClubById,
  listClubOrganizersWithUsers,
  userClubSubscriptions,
  userTagSubscriptions,
  users,
  type Club,
  type ClubAnnouncement,
  type ClubAnnouncementAudience,
  type Event,
  type Tag,
} from "@/database";
import { db } from "@/server/db";
import {
  buildAdminEventModerationEmail,
  buildClubAnnouncementEmail,
  buildClubMemberAddedEmail,
  buildClubStatusEmail,
  buildEventCancelledEmail,
  buildEventPublishedEmail,
  buildEventUpdatedEmail,
  dispatchEmails,
  type EmailDispatchMessage,
  type EmailDispatchSummary,
} from "./emailService";

export interface ResolvedRecipient {
  userId: string | null;
  email: string;
  fullName: string | null;
}

export function summarizeLocation(event: Pick<Event, "locationName" | "locationAddress" | "meetingUrl">): string {
  const parts = [event.locationName, event.locationAddress, event.meetingUrl]
    .map((v) => v?.trim())
    .filter(Boolean);
  return parts.length > 0 ? parts.join(" · ") : "Location TBA";
}

function dedupeRecipients(items: ResolvedRecipient[]): ResolvedRecipient[] {
  const byEmail = new Map<string, ResolvedRecipient>();
  for (const item of items) {
    const email = item.email.trim().toLowerCase();
    if (!email || !email.includes("@")) continue;
    const existing = byEmail.get(email);
    if (!existing) {
      byEmail.set(email, { ...item, email });
    } else if (!existing.userId && item.userId) {
      byEmail.set(email, { ...item, email });
    }
  }
  return Array.from(byEmail.values());
}

async function resolveClubOrganizersAndContact(params: {
  clubId: string | null;
  clubContactEmail?: string | null;
  fallbackCreatorId?: string | null;
}): Promise<ResolvedRecipient[]> {
  const list: ResolvedRecipient[] = [];

  if (params.clubId) {
    const organizers = await listClubOrganizersWithUsers([params.clubId]);
    for (const org of organizers) {
      if (org.isActive) {
        list.push({
          userId: org.userId,
          email: org.email,
          fullName: org.fullName,
        });
      }
    }
  }

  if (params.fallbackCreatorId) {
    const [creator] = await db
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        isActive: users.isActive,
      })
      .from(users)
      .where(eq(users.id, params.fallbackCreatorId))
      .limit(1);
    if (creator && creator.isActive) {
      list.push({
        userId: creator.id,
        email: creator.email,
        fullName: creator.fullName,
      });
    }
  }

  if (params.clubContactEmail?.trim()) {
    list.push({
      userId: null,
      email: params.clubContactEmail.trim(),
      fullName: null,
    });
  }

  return dedupeRecipients(list);
}

async function resolveClubMemberRecipients(clubId: string): Promise<ResolvedRecipient[]> {
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
    })
    .from(clubMemberships)
    .innerJoin(users, eq(clubMemberships.userId, users.id))
    .where(
      and(
        eq(clubMemberships.clubId, clubId),
        eq(users.isActive, true),
      ),
    );
  return rows;
}

async function resolveClubSubscriberRecipients(clubId: string): Promise<ResolvedRecipient[]> {
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
    })
    .from(userClubSubscriptions)
    .innerJoin(users, eq(userClubSubscriptions.userId, users.id))
    .where(
      and(
        eq(userClubSubscriptions.clubId, clubId),
        eq(userClubSubscriptions.notifyEmail, true),
        eq(users.isActive, true),
      ),
    );
  return rows;
}

async function resolveTagSubscriberRecipients(tagIds: string[]): Promise<ResolvedRecipient[]> {
  if (tagIds.length === 0) return [];
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
    })
    .from(userTagSubscriptions)
    .innerJoin(users, eq(userTagSubscriptions.userId, users.id))
    .where(
      and(
        inArray(userTagSubscriptions.tagId, tagIds),
        eq(userTagSubscriptions.notifyEmail, true),
        eq(users.isActive, true),
      ),
    );
  return rows;
}

async function resolveEventRegistrantRecipients(eventId: string): Promise<ResolvedRecipient[]> {
  const rows = await db
    .select({
      userId: users.id,
      email: users.email,
      fullName: users.fullName,
    })
    .from(eventRegistrations)
    .innerJoin(users, eq(eventRegistrations.userId, users.id))
    .where(
      and(
        eq(eventRegistrations.eventId, eventId),
        isNull(eventRegistrations.cancelledAt),
        eq(users.isActive, true),
      ),
    );
  return rows;
}

export const NotificationService = {
  async notifyOrganizersOfAdminEventModeration(params: {
    event: {
      id: string | null;
      title: string;
      clubId: string | null;
      createdBy: string;
    };
    club: Pick<Club, "id" | "name" | "contactEmail"> | null;
    actor: { id: string; fullName: string };
    action: "removed" | "cancelled";
    reason: string;
  }): Promise<EmailDispatchSummary> {
    const clubName = params.club?.name ?? "HCMUS Campus";
    const recipients = await resolveClubOrganizersAndContact({
      clubId: params.event.clubId,
      clubContactEmail: params.club?.contactEmail,
      fallbackCreatorId: params.event.createdBy,
    });

    const userIds = Array.from(
      new Set(recipients.map((r) => r.userId).filter((id): id is string => Boolean(id))),
    );
    if (userIds.length > 0) {
      const actionVerb = params.action === "removed" ? "removed" : "cancelled";
      await createNotifications(
        userIds.map((userId) => ({
          userId,
          type:
            params.action === "removed"
              ? "event_removed_by_admin"
              : "event_cancelled",
          title: `Event ${actionVerb} by admin: ${params.event.title}`,
          body: `${params.actor.fullName} ${actionVerb} "${params.event.title}" (${clubName}). Reason: ${params.reason}`,
          href: "/organizer",
          clubId: params.event.clubId,
          eventId: params.action === "removed" ? null : params.event.id,
          metadata: { reason: params.reason, action: params.action },
        })),
      ).catch((err) => {
        console.error("[NotificationService] Admin moderation bell insert failed:", err);
      });
    }

    const emailContent = buildAdminEventModerationEmail({
      action: params.action,
      eventTitle: params.event.title,
      clubName,
      actorName: params.actor.fullName,
      reason: params.reason,
    });

    const emailMessages: EmailDispatchMessage[] = recipients.map((r) => ({
      recipientUserId: r.userId,
      recipientEmail: r.email,
      recipientName: r.fullName,
      subject: emailContent.subject,
      text: emailContent.text,
      html: emailContent.html,
      templateType:
        params.action === "removed"
          ? "admin_event_removed_uc16"
          : "admin_event_cancelled_uc16",
      clubId: params.event.clubId,
      eventId: params.action === "removed" ? null : params.event.id,
    }));

    return dispatchEmails(emailMessages);
  },

  async notifyOrganizersOfClubStatusChange(params: {
    club: Pick<Club, "id" | "name" | "contactEmail" | "createdBy">;
    actor: { id: string; fullName: string };
    action: "approved" | "rejected" | "suspended" | "reactivated";
    reason?: string | null;
  }): Promise<EmailDispatchSummary> {
    const recipients = await resolveClubOrganizersAndContact({
      clubId: params.club.id,
      clubContactEmail: params.club.contactEmail,
      fallbackCreatorId: params.club.createdBy,
    });

    const typeMap = {
      approved: "club_approved",
      rejected: "club_rejected",
      suspended: "club_suspended",
      reactivated: "club_reactivated",
    } as const;

    const titleMap = {
      approved: `${params.club.name} was verified`,
      rejected: `${params.club.name} proposal was rejected`,
      suspended: `${params.club.name} was suspended`,
      reactivated: `${params.club.name} was reactivated`,
    } as const;

    const bodyBase = {
      approved: `Verified by ${params.actor.fullName}. Your club can now publish events.`,
      rejected: `Reviewed by ${params.actor.fullName}.`,
      suspended: `Suspended by ${params.actor.fullName}. Public visibility and event publishing are paused.`,
      reactivated: `Reactivated by ${params.actor.fullName}. Your club is active again.`,
    } as const;

    const userIds = Array.from(
      new Set(recipients.map((r) => r.userId).filter((id): id is string => Boolean(id))),
    );
    if (userIds.length > 0) {
      await createNotifications(
        userIds.map((userId) => ({
          userId,
          type: typeMap[params.action],
          title: titleMap[params.action],
          body: params.reason
            ? `${bodyBase[params.action]} Reason: ${params.reason}`
            : bodyBase[params.action],
          href:
            params.action === "rejected"
              ? "/organizer?section=clubs"
              : `/organizer/clubs/${params.club.id}`,
          clubId: params.club.id,
          metadata: params.reason ? { reason: params.reason } : null,
        })),
      ).catch((err) => {
        console.error("[NotificationService] Club status bell insert failed:", err);
      });
    }

    const emailContent = buildClubStatusEmail({
      action: params.action,
      clubName: params.club.name,
      clubId: params.club.id,
      actorName: params.actor.fullName,
      reason: params.reason,
    });

    return dispatchEmails(
      recipients.map((r) => ({
        recipientUserId: r.userId,
        recipientEmail: r.email,
        recipientName: r.fullName,
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
        templateType: `club_${params.action}`,
        clubId: params.club.id,
      })),
    );
  },

  async notifyClubEventPublished(params: {
    event: Event;
    club: Pick<Club, "id" | "name"> | null;
    tags: Array<Pick<Tag, "id" | "name">>;
  }): Promise<EmailDispatchSummary> {
    const club =
      params.club ?? (params.event.clubId ? await findClubById(params.event.clubId) : null);
    const clubName = club?.name ?? "HCMUS Campus";
    const [members, clubSubs, tagSubs] = await Promise.all([
      club ? resolveClubMemberRecipients(club.id) : Promise.resolve([]),
      club ? resolveClubSubscriberRecipients(club.id) : Promise.resolve([]),
      resolveTagSubscriberRecipients(params.tags.map((t) => t.id)),
    ]);

    const recipients = dedupeRecipients([...members, ...clubSubs, ...tagSubs]);
    if (recipients.length === 0) {
      return { recipientCount: 0, sentCount: 0, loggedCount: 0, failedCount: 0 };
    }

    const userIds = Array.from(
      new Set(recipients.map((r) => r.userId).filter((id): id is string => Boolean(id))),
    );
    if (userIds.length > 0) {
      await createNotifications(
        userIds.map((userId) => ({
          userId,
          type: "event_published",
          title: `New event from ${clubName}: ${params.event.title}`,
          body: `${summarizeLocation(params.event)}`,
          href: `/events/${params.event.slug}`,
          clubId: club?.id ?? null,
          eventId: params.event.id,
        })),
      ).catch((err) => {
        console.error("[NotificationService] Event publish bell insert failed:", err);
      });
    }

    const emailContent = buildEventPublishedEmail({
      eventTitle: params.event.title,
      eventSlug: params.event.slug,
      clubName,
      startAt: params.event.startAt,
      endAt: params.event.endAt,
      locationSummary: summarizeLocation(params.event),
      tags: params.tags.map((t) => t.name),
    });

    return dispatchEmails(
      recipients.map((r) => ({
        recipientUserId: r.userId,
        recipientEmail: r.email,
        recipientName: r.fullName,
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
        templateType: "event_published",
        clubId: club?.id ?? null,
        eventId: params.event.id,
      })),
    );
  },

  async notifyClubEventUpdated(params: {
    event: Event;
    club: Pick<Club, "id" | "name"> | null;
  }): Promise<EmailDispatchSummary> {
    const club =
      params.club ?? (params.event.clubId ? await findClubById(params.event.clubId) : null);
    const clubName = club?.name ?? "HCMUS Campus";
    const [registrants, members] = await Promise.all([
      resolveEventRegistrantRecipients(params.event.id),
      club ? resolveClubMemberRecipients(club.id) : Promise.resolve([]),
    ]);

    const recipients = dedupeRecipients([...registrants, ...members]);
    if (recipients.length === 0) {
      return { recipientCount: 0, sentCount: 0, loggedCount: 0, failedCount: 0 };
    }

    const userIds = Array.from(
      new Set(recipients.map((r) => r.userId).filter((id): id is string => Boolean(id))),
    );
    if (userIds.length > 0) {
      await createNotifications(
        userIds.map((userId) => ({
          userId,
          type: "event_updated",
          title: `Event updated: ${params.event.title}`,
          body: `${clubName} updated schedule or location details (${summarizeLocation(params.event)}).`,
          href: `/events/${params.event.slug}`,
          clubId: club?.id ?? null,
          eventId: params.event.id,
        })),
      ).catch((err) => {
        console.error("[NotificationService] Event update bell insert failed:", err);
      });
    }

    const emailContent = buildEventUpdatedEmail({
      eventTitle: params.event.title,
      eventSlug: params.event.slug,
      clubName,
      startAt: params.event.startAt,
      endAt: params.event.endAt,
      locationSummary: summarizeLocation(params.event),
    });

    return dispatchEmails(
      recipients.map((r) => ({
        recipientUserId: r.userId,
        recipientEmail: r.email,
        recipientName: r.fullName,
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
        templateType: "event_updated",
        clubId: club?.id ?? null,
        eventId: params.event.id,
      })),
    );
  },

  async notifyClubEventCancelled(params: {
    event: Event;
    club: Pick<Club, "id" | "name"> | null;
    reason?: string | null;
  }): Promise<EmailDispatchSummary> {
    const club =
      params.club ?? (params.event.clubId ? await findClubById(params.event.clubId) : null);
    const clubName = club?.name ?? "HCMUS Campus";
    const [registrants, members, subs] = await Promise.all([
      resolveEventRegistrantRecipients(params.event.id),
      club ? resolveClubMemberRecipients(club.id) : Promise.resolve([]),
      club ? resolveClubSubscriberRecipients(club.id) : Promise.resolve([]),
    ]);

    const recipients = dedupeRecipients([...registrants, ...members, ...subs]);
    if (recipients.length === 0) {
      return { recipientCount: 0, sentCount: 0, loggedCount: 0, failedCount: 0 };
    }

    const userIds = Array.from(
      new Set(recipients.map((r) => r.userId).filter((id): id is string => Boolean(id))),
    );
    if (userIds.length > 0) {
      await createNotifications(
        userIds.map((userId) => ({
          userId,
          type: "event_cancelled",
          title: `Event cancelled: ${params.event.title}`,
          body: params.reason
            ? `${clubName} cancelled this event. Note: ${params.reason}`
            : `${clubName} cancelled this event.`,
          href: `/events/${params.event.slug}`,
          clubId: club?.id ?? null,
          eventId: params.event.id,
        })),
      ).catch((err) => {
        console.error("[NotificationService] Event cancel bell insert failed:", err);
      });
    }

    const emailContent = buildEventCancelledEmail({
      eventTitle: params.event.title,
      clubName,
      startAt: params.event.startAt,
      reason: params.reason,
    });

    return dispatchEmails(
      recipients.map((r) => ({
        recipientUserId: r.userId,
        recipientEmail: r.email,
        recipientName: r.fullName,
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
        templateType: "event_cancelled",
        clubId: club?.id ?? null,
        eventId: params.event.id,
      })),
    );
  },

  async notifyStudentAddedToClub(params: {
    club: Pick<Club, "id" | "name" | "slug">;
    student: { id: string; email: string; fullName: string };
    addedBy: { fullName: string };
    memberTitle?: string | null;
  }): Promise<EmailDispatchSummary> {
    await createNotifications([
      {
        userId: params.student.id,
        type: "club_member_added",
        title: `Added to ${params.club.name}`,
        body: params.memberTitle
          ? `${params.addedBy.fullName} added you as ${params.memberTitle}.`
          : `${params.addedBy.fullName} added you to the club member roster.`,
        href: `/clubs/${params.club.slug}`,
        clubId: params.club.id,
      },
    ]).catch((err) => {
      console.error("[NotificationService] Member added bell insert failed:", err);
    });

    const emailContent = buildClubMemberAddedEmail({
      clubName: params.club.name,
      clubSlug: params.club.slug,
      addedByName: params.addedBy.fullName,
      memberTitle: params.memberTitle,
    });

    return dispatchEmails([
      {
        recipientUserId: params.student.id,
        recipientEmail: params.student.email,
        recipientName: params.student.fullName,
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
        templateType: "club_member_added",
        clubId: params.club.id,
      },
    ]);
  },

  async resolveManualClubAudience(params: {
    clubId: string;
    eventId?: string | null;
    audiences: ClubAnnouncementAudience[];
  }): Promise<ResolvedRecipient[]> {
    const tasks: Array<Promise<ResolvedRecipient[]>> = [];
    if (params.audiences.includes("members")) {
      tasks.push(resolveClubMemberRecipients(params.clubId));
    }
    if (params.audiences.includes("subscribers")) {
      tasks.push(resolveClubSubscriberRecipients(params.clubId));
    }
    if (params.audiences.includes("registrants") && params.eventId) {
      tasks.push(resolveEventRegistrantRecipients(params.eventId));
    }
    const lists = await Promise.all(tasks);
    return dedupeRecipients(lists.flat());
  },

  async sendManualClubNotification(params: {
    actor: { id: string; fullName: string };
    club: Pick<Club, "id" | "name" | "slug">;
    event: Event | null;
    audiences: ClubAnnouncementAudience[];
    subject: string;
    message: string;
  }): Promise<{
    announcement: ClubAnnouncement;
    emailDelivery: EmailDispatchSummary;
  }> {
    const recipients = await this.resolveManualClubAudience({
      clubId: params.club.id,
      eventId: params.event?.id ?? null,
      audiences: params.audiences,
    });

    const userIds = Array.from(
      new Set(recipients.map((r) => r.userId).filter((id): id is string => Boolean(id))),
    );
    if (userIds.length > 0) {
      await createNotifications(
        userIds.map((userId) => ({
          userId,
          type: "club_announcement",
          title: `[${params.club.name}] ${params.subject}`,
          body: params.message.slice(0, 240),
          href: params.event
            ? `/events/${params.event.slug}`
            : `/clubs/${params.club.slug}`,
          clubId: params.club.id,
          eventId: params.event?.id ?? null,
        })),
      ).catch((err) => {
        console.error("[NotificationService] Announcement bell insert failed:", err);
      });
    }

    const emailContent = buildClubAnnouncementEmail({
      clubName: params.club.name,
      senderName: params.actor.fullName,
      subject: params.subject,
      message: params.message,
      eventTitle: params.event?.title ?? null,
      eventSlug: params.event?.slug ?? null,
      eventStartAt: params.event?.startAt ?? null,
      locationSummary: params.event ? summarizeLocation(params.event) : null,
    });

    const emailDelivery = await dispatchEmails(
      recipients.map((r) => ({
        recipientUserId: r.userId,
        recipientEmail: r.email,
        recipientName: r.fullName,
        subject: emailContent.subject,
        text: emailContent.text,
        html: emailContent.html,
        templateType: "club_announcement",
        clubId: params.club.id,
        eventId: params.event?.id ?? null,
      })),
    );

    const announcement = await createClubAnnouncement({
      clubId: params.club.id,
      eventId: params.event?.id ?? null,
      senderId: params.actor.id,
      senderNameSnapshot: params.actor.fullName,
      subject: params.subject,
      message: params.message,
      audience: params.audiences,
      recipientCount: emailDelivery.recipientCount,
      emailsSent: emailDelivery.sentCount,
      emailsLogged: emailDelivery.loggedCount,
      emailsFailed: emailDelivery.failedCount,
    });

    return { announcement, emailDelivery };
  },
};

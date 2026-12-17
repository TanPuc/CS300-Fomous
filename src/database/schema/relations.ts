import { relations } from "drizzle-orm";
import { adminAuditLogs } from "./admin-audit-logs";
import { calendarConnections } from "./calendar-connections";
import { calendarEventLinks } from "./calendar-event-links";
import { clubAnnouncements } from "./club-announcements";
import { clubAuditLogs } from "./club-audit-logs";
import { clubMemberships } from "./club-memberships";
import { clubs } from "./clubs";
import { emailDeliveries } from "./email-deliveries";
import { eventAuditLogs } from "./event-audit-logs";
import { eventRegistrations } from "./event-registrations";
import { eventResources } from "./event-resources";
import { eventTags } from "./event-tags";
import { events } from "./events";
import { feedExtractedEvents } from "./feed-extracted-events";
import { feedFetchCheckpoints } from "./feed-fetch-checkpoints";
import { feedFetchErrors } from "./feed-fetch-errors";
import { feedFetchRuns } from "./feed-fetch-runs";
import { feedPosts } from "./feed-posts";
import { mediaAssets } from "./media-assets";
import { notifications } from "./notifications";
import { tags } from "./tags";
import { userClubSubscriptions } from "./user-club-subscriptions";
import { userTagSubscriptions } from "./user-tag-subscriptions";
import { users } from "./users";

export const usersRelations = relations(users, ({ many }) => ({
  createdClubs: many(clubs, { relationName: "clubs_created_by" }),
  verifiedClubs: many(clubs, { relationName: "clubs_verified_by" }),
  clubMemberships: many(clubMemberships),
  membershipsGranted: many(clubMemberships, {
    relationName: "club_memberships_granted_by",
  }),
  createdEvents: many(events, { relationName: "events_created_by" }),
  addedEventResources: many(eventResources),
  clubSubscriptions: many(userClubSubscriptions),
  tagSubscriptions: many(userTagSubscriptions),
  calendarConnections: many(calendarConnections),
  createdFeedCheckpoints: many(feedFetchCheckpoints),
  createdTags: many(tags),
  adminAuditLogsAsActor: many(adminAuditLogs, {
    relationName: "admin_audit_logs_actor",
  }),
  adminAuditLogsAsTarget: many(adminAuditLogs, {
    relationName: "admin_audit_logs_target",
  }),
}));

export const clubsRelations = relations(clubs, ({ one, many }) => ({
  createdBy: one(users, {
    fields: [clubs.createdBy],
    references: [users.id],
    relationName: "clubs_created_by",
  }),
  verifiedBy: one(users, {
    fields: [clubs.verifiedBy],
    references: [users.id],
    relationName: "clubs_verified_by",
  }),
  memberships: many(clubMemberships),
  events: many(events),
  subscriptions: many(userClubSubscriptions),
  feedFetchRuns: many(feedFetchRuns),
}));

export const clubMembershipsRelations = relations(
  clubMemberships,
  ({ one }) => ({
    club: one(clubs, {
      fields: [clubMemberships.clubId],
      references: [clubs.id],
    }),
    user: one(users, {
      fields: [clubMemberships.userId],
      references: [users.id],
    }),
    grantedByUser: one(users, {
      fields: [clubMemberships.grantedBy],
      references: [users.id],
      relationName: "club_memberships_granted_by",
    }),
  }),
);

export const tagsRelations = relations(tags, ({ one, many }) => ({
  createdBy: one(users, {
    fields: [tags.createdBy],
    references: [users.id],
  }),
  eventTags: many(eventTags),
  subscriptions: many(userTagSubscriptions),
}));

export const eventsRelations = relations(events, ({ one, many }) => ({
  club: one(clubs, {
    fields: [events.clubId],
    references: [clubs.id],
  }),
  createdBy: one(users, {
    fields: [events.createdBy],
    references: [users.id],
    relationName: "events_created_by",
  }),
  eventTags: many(eventTags),
  resources: many(eventResources),
  calendarLinks: many(calendarEventLinks),
}));

export const eventTagsRelations = relations(eventTags, ({ one }) => ({
  event: one(events, {
    fields: [eventTags.eventId],
    references: [events.id],
  }),
  tag: one(tags, {
    fields: [eventTags.tagId],
    references: [tags.id],
  }),
}));

export const eventResourcesRelations = relations(
  eventResources,
  ({ one }) => ({
    event: one(events, {
      fields: [eventResources.eventId],
      references: [events.id],
    }),
    addedBy: one(users, {
      fields: [eventResources.addedBy],
      references: [users.id],
    }),
  }),
);

export const userClubSubscriptionsRelations = relations(
  userClubSubscriptions,
  ({ one }) => ({
    user: one(users, {
      fields: [userClubSubscriptions.userId],
      references: [users.id],
    }),
    club: one(clubs, {
      fields: [userClubSubscriptions.clubId],
      references: [clubs.id],
    }),
  }),
);

export const userTagSubscriptionsRelations = relations(
  userTagSubscriptions,
  ({ one }) => ({
    user: one(users, {
      fields: [userTagSubscriptions.userId],
      references: [users.id],
    }),
    tag: one(tags, {
      fields: [userTagSubscriptions.tagId],
      references: [tags.id],
    }),
  }),
);

export const calendarConnectionsRelations = relations(
  calendarConnections,
  ({ one, many }) => ({
    user: one(users, {
      fields: [calendarConnections.userId],
      references: [users.id],
    }),
    eventLinks: many(calendarEventLinks),
  }),
);

export const calendarEventLinksRelations = relations(
  calendarEventLinks,
  ({ one }) => ({
    connection: one(calendarConnections, {
      fields: [calendarEventLinks.connectionId],
      references: [calendarConnections.id],
    }),
    event: one(events, {
      fields: [calendarEventLinks.eventId],
      references: [events.id],
    }),
  }),
);

export const feedFetchCheckpointsRelations = relations(
  feedFetchCheckpoints,
  ({ one }) => ({
    createdBy: one(users, {
      fields: [feedFetchCheckpoints.createdBy],
      references: [users.id],
    }),
  }),
);

export const feedFetchRunsRelations = relations(feedFetchRuns, ({ one, many }) => ({
  club: one(clubs, {
    fields: [feedFetchRuns.clubId],
    references: [clubs.id],
  }),
  triggeredByUser: one(users, {
    fields: [feedFetchRuns.triggeredBy],
    references: [users.id],
  }),
  errors: many(feedFetchErrors),
}));

export const feedPostsRelations = relations(feedPosts, ({ many }) => ({
  extractedEvents: many(feedExtractedEvents),
}));

export const feedExtractedEventsRelations = relations(
  feedExtractedEvents,
  ({ one }) => ({
    post: one(feedPosts, {
      fields: [feedExtractedEvents.postUrl],
      references: [feedPosts.url],
    }),
    club: one(clubs, {
      fields: [feedExtractedEvents.clubId],
      references: [clubs.id],
    }),
    reviewedByUser: one(users, {
      fields: [feedExtractedEvents.reviewedBy],
      references: [users.id],
    }),
    editedByUser: one(users, {
      fields: [feedExtractedEvents.editedBy],
      references: [users.id],
    }),
    publishedEvent: one(events, {
      fields: [feedExtractedEvents.publishedEventId],
      references: [events.id],
    }),
  }),
);

export const feedFetchErrorsRelations = relations(feedFetchErrors, ({ one }) => ({
  run: one(feedFetchRuns, {
    fields: [feedFetchErrors.runId],
    references: [feedFetchRuns.id],
  }),
}));

export const eventRegistrationsRelations = relations(
  eventRegistrations,
  ({ one }) => ({
    user: one(users, {
      fields: [eventRegistrations.userId],
      references: [users.id],
    }),
    event: one(events, {
      fields: [eventRegistrations.eventId],
      references: [events.id],
    }),
  }),
);

export const adminAuditLogsRelations = relations(adminAuditLogs, ({ one }) => ({
  actor: one(users, {
    fields: [adminAuditLogs.actorId],
    references: [users.id],
    relationName: "admin_audit_logs_actor",
  }),
  targetUser: one(users, {
    fields: [adminAuditLogs.targetUserId],
    references: [users.id],
    relationName: "admin_audit_logs_target",
  }),
}));

export const mediaAssetsRelations = relations(mediaAssets, ({ one }) => ({
  event: one(events, {
    fields: [mediaAssets.eventId],
    references: [events.id],
  }),
  uploadedByUser: one(users, {
    fields: [mediaAssets.uploadedBy],
    references: [users.id],
  }),
}));

export const eventAuditLogsRelations = relations(eventAuditLogs, ({ one }) => ({
  event: one(events, {
    fields: [eventAuditLogs.eventId],
    references: [events.id],
  }),
  club: one(clubs, {
    fields: [eventAuditLogs.clubId],
    references: [clubs.id],
  }),
  actor: one(users, {
    fields: [eventAuditLogs.actorId],
    references: [users.id],
  }),
}));

export const clubAuditLogsRelations = relations(clubAuditLogs, ({ one }) => ({
  club: one(clubs, {
    fields: [clubAuditLogs.clubId],
    references: [clubs.id],
  }),
  actor: one(users, {
    fields: [clubAuditLogs.actorId],
    references: [users.id],
  }),
  targetUser: one(users, {
    fields: [clubAuditLogs.targetUserId],
    references: [users.id],
  }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  user: one(users, {
    fields: [notifications.userId],
    references: [users.id],
  }),
  club: one(clubs, {
    fields: [notifications.clubId],
    references: [clubs.id],
  }),
  event: one(events, {
    fields: [notifications.eventId],
    references: [events.id],
  }),
}));

export const emailDeliveriesRelations = relations(emailDeliveries, ({ one }) => ({
  recipientUser: one(users, {
    fields: [emailDeliveries.recipientUserId],
    references: [users.id],
  }),
  club: one(clubs, {
    fields: [emailDeliveries.clubId],
    references: [clubs.id],
  }),
  event: one(events, {
    fields: [emailDeliveries.eventId],
    references: [events.id],
  }),
}));

export const clubAnnouncementsRelations = relations(clubAnnouncements, ({ one }) => ({
  club: one(clubs, {
    fields: [clubAnnouncements.clubId],
    references: [clubs.id],
  }),
  event: one(events, {
    fields: [clubAnnouncements.eventId],
    references: [events.id],
  }),
  sender: one(users, {
    fields: [clubAnnouncements.senderId],
    references: [users.id],
  }),
}));

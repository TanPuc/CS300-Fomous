import { pgEnum } from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", [
  "student",
  "club_organizer",
  "platform_admin",
]);

export const clubStatusEnum = pgEnum("club_status", [
  "pending",
  "verified",
  "suspended",
]);

export const eventPublicationStatusEnum = pgEnum("event_publication_status", [
  "draft",
  "published",
  "cancelled",
]);

export const eventLifecycleStatusEnum = pgEnum("event_lifecycle_status", [
  "upcoming",
  "happening_now",
  "archived",
]);

export const eventResourceTypeEnum = pgEnum("event_resource_type", [
  "recap",
  "slides",
  "photos",
  "video",
  "link",
  "other",
]);

export const calendarProviderEnum = pgEnum("calendar_provider", ["google"]);

export const calendarSyncStatusEnum = pgEnum("calendar_sync_status", [
  "pending",
  "synced",
  "failed",
  "removed",
]);

export const feedRunStatusEnum = pgEnum("feed_run_status", [
  "queued",
  "running",
  "succeeded",
  "failed",
]);

export const adminAuditActionEnum = pgEnum("admin_audit_action", [
  "role_changed",
  "account_suspended",
  "account_reactivated",
  "role_and_status_changed",
]);

export const eventAuditActionEnum = pgEnum("event_audit_action", [
  "created",
  "updated",
  "published",
  "cancelled",
  "soft_deleted",
  "hard_deleted",
  "resources_updated",
]);

export type UserRole = (typeof userRoleEnum.enumValues)[number];
export type ClubStatus = (typeof clubStatusEnum.enumValues)[number];
export type EventPublicationStatus =
  (typeof eventPublicationStatusEnum.enumValues)[number];
export type EventLifecycleStatus =
  (typeof eventLifecycleStatusEnum.enumValues)[number];
export type EventResourceType =
  (typeof eventResourceTypeEnum.enumValues)[number];
export type CalendarProvider = (typeof calendarProviderEnum.enumValues)[number];
export type CalendarSyncStatus =
  (typeof calendarSyncStatusEnum.enumValues)[number];
export type FeedRunStatus = (typeof feedRunStatusEnum.enumValues)[number];
export type AdminAuditAction = (typeof adminAuditActionEnum.enumValues)[number];
export type EventAuditAction = (typeof eventAuditActionEnum.enumValues)[number];

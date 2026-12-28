import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { bytea, citext } from "./columns";
import { userRoleEnum } from "./enums";

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: citext("email").notNull(),
    passwordHash: text("password_hash"),
    fullName: text("full_name").notNull(),
    avatarUrl: text("avatar_url"),
    auth0Subject: text("auth0_subject"),
    studentId: text("student_id"),
    faculty: text("faculty"),
    profileAvatar: bytea("profile_avatar"),
    role: userRoleEnum("role").notNull().default("student"),
    emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
    lastLoginAt: timestamp("last_login_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    digestFrequency: text("digest_frequency").notNull().default("daily"),
    digestDrlOnly: boolean("digest_drl_only").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("users_email_unique").on(table.email),
    uniqueIndex("users_auth0_subject_unique").on(table.auth0Subject),
    index("users_role_idx").on(table.role),
    index("users_is_active_idx").on(table.isActive),
    check(
      "users_full_name_non_blank",
      sql`length(btrim(${table.fullName})) > 0`,
    ),
  ],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type UserUpdate = Partial<
  Omit<NewUser, "id" | "passwordHash" | "createdAt" | "updatedAt">
>;
export type SafeUser = Omit<
  User,
  | "passwordHash"
  | "auth0Subject"
  | "studentId"
  | "faculty"
  | "profileAvatar"
  | "digestFrequency"
  | "digestDrlOnly"
>;

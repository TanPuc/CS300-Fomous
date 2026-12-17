import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { isSessionRevoked } from "../../lib/rbac";
import { db } from "../client";
import {
  adminAuditLogs,
  users,
  type AdminAuditAction,
  type AdminAuditLog,
  type UserRole,
} from "../schema";
import {
  buildPaginated,
  escapeLike,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export const ADMIN_AUTH_ADVISORY_LOCK_KEY = 918273645;
export const LAST_ADMIN_REQUIRED_MESSAGE =
  "Cannot modify role: System requires at least one active Administrator.";

export const adminDirectoryUserColumns = {
  id: users.id,
  email: users.email,
  fullName: users.fullName,
  studentId: users.studentId,
  faculty: users.faculty,
  role: users.role,
  isActive: users.isActive,
  emailVerifiedAt: users.emailVerifiedAt,
  lastLoginAt: users.lastLoginAt,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
} as const;

export type AdminDirectoryUser = {
  id: string;
  email: string;
  fullName: string;
  studentId: string | null;
  faculty: string | null;
  role: UserRole;
  isActive: boolean;
  emailVerifiedAt: Date | null;
  lastLoginAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

export type AdminUserSortKey =
  | "createdAt"
  | "updatedAt"
  | "fullName"
  | "email"
  | "lastLoginAt"
  | "role";

export type AdminUserStatusFilter = "active" | "suspended";

export interface AdminUserListFilters {
  search?: string;
  role?: UserRole;
  status?: AdminUserStatusFilter;
}

export type AdminUserListInput = PaginationInput &
  SortInput<AdminUserSortKey> &
  AdminUserListFilters;

export interface AdminAuditLogListFilters {
  action?: AdminAuditAction;
  search?: string;
}

export type AdminAuditLogListInput = PaginationInput & AdminAuditLogListFilters;

export interface UpdateUserAuthorizationInput {
  actorId: string;
  targetUserId: string;
  role?: UserRole;
  isActive?: boolean;
  reason?: string | null;
  sessionCreatedAt?: number | null;
}

export type UpdateUserAuthorizationErrorCode =
  | "ACTOR_FORBIDDEN"
  | "ACTOR_SESSION_REVOKED"
  | "SELF_DEMOTION"
  | "SELF_SUSPENSION"
  | "USER_NOT_FOUND"
  | "NO_CHANGES"
  | "LAST_ADMIN_REQUIRED";

export type UpdateUserAuthorizationResult =
  | {
      ok: true;
      user: AdminDirectoryUser;
      auditLog: AdminAuditLog;
    }
  | {
      ok: false;
      code: UpdateUserAuthorizationErrorCode;
      message: string;
    };

const adminUserSortColumns = {
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
  fullName: users.fullName,
  email: users.email,
  role: users.role,
} as const;

export async function listAdminUsers(
  input: AdminUserListInput = {},
): Promise<Paginated<AdminDirectoryUser>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  const search = input.search?.trim();
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    conditions.push(
      or(
        ilike(users.fullName, pattern),
        ilike(users.email, pattern),
        ilike(users.studentId, pattern),
      ) as SQL,
    );
  }

  if (input.role) {
    conditions.push(eq(users.role, input.role));
  }

  if (input.status === "active") {
    conditions.push(eq(users.isActive, true));
  } else if (input.status === "suspended") {
    conditions.push(eq(users.isActive, false));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortOrder = input.sortOrder === "asc" ? "asc" : "desc";
  const tieBreaker = sortOrder === "asc" ? asc(users.id) : desc(users.id);

  let primaryOrder: SQL;
  if (input.sortBy === "lastLoginAt") {
    primaryOrder =
      sortOrder === "asc"
        ? sql`${users.lastLoginAt} asc nulls last`
        : sql`${users.lastLoginAt} desc nulls last`;
  } else {
    const column =
      (input.sortBy &&
        adminUserSortColumns[
          input.sortBy as keyof typeof adminUserSortColumns
        ]) ??
      adminUserSortColumns.createdAt;
    primaryOrder = sortOrder === "asc" ? asc(column) : desc(column);
  }

  const [items, [totalRow]] = await Promise.all([
    db
      .select(adminDirectoryUserColumns)
      .from(users)
      .where(where)
      .orderBy(primaryOrder, tieBreaker)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(users).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function listAdminAuditLogs(
  input: AdminAuditLogListInput = {},
): Promise<Paginated<AdminAuditLog>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.action) {
    conditions.push(eq(adminAuditLogs.action, input.action));
  }

  const search = input.search?.trim();
  if (search) {
    const pattern = `%${escapeLike(search)}%`;
    conditions.push(
      or(
        ilike(adminAuditLogs.actorNameSnapshot, pattern),
        ilike(adminAuditLogs.actorEmailSnapshot, pattern),
        ilike(adminAuditLogs.targetNameSnapshot, pattern),
        ilike(adminAuditLogs.targetEmailSnapshot, pattern),
        ilike(adminAuditLogs.reason, pattern),
      ) as SQL,
    );
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(adminAuditLogs)
      .where(where)
      .orderBy(desc(adminAuditLogs.createdAt), desc(adminAuditLogs.id))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(adminAuditLogs).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function updateUserAuthorization(
  input: UpdateUserAuthorizationInput,
): Promise<UpdateUserAuthorizationResult> {
  return db.transaction(async (tx) => {
    await tx.execute(
      sql`SELECT pg_advisory_xact_lock(${ADMIN_AUTH_ADVISORY_LOCK_KEY})`,
    );

    const [actor] = await tx
      .select({
        id: users.id,
        email: users.email,
        fullName: users.fullName,
        role: users.role,
        isActive: users.isActive,
        latestStatusChangeAt: sql<Date | string | null>`(
          select max("admin_audit_logs"."created_at")
          from "admin_audit_logs"
          where "admin_audit_logs"."target_user_id" = "users"."id"
            and "admin_audit_logs"."previous_is_active" is distinct from "admin_audit_logs"."new_is_active"
        )`,
      })
      .from(users)
      .where(eq(users.id, input.actorId))
      .limit(1);

    if (!actor || !actor.isActive || actor.role !== "platform_admin") {
      return {
        ok: false,
        code: "ACTOR_FORBIDDEN",
        message: "You do not have permission to make this request.",
      };
    }

    if (
      input.sessionCreatedAt !== undefined &&
      isSessionRevoked(input.sessionCreatedAt, actor.latestStatusChangeAt)
    ) {
      return {
        ok: false,
        code: "ACTOR_SESSION_REVOKED",
        message: "Your session is no longer valid. Please sign in again.",
      };
    }

    const [target] = await tx
      .select(adminDirectoryUserColumns)
      .from(users)
      .where(eq(users.id, input.targetUserId))
      .limit(1);

    if (!target) {
      return {
        ok: false,
        code: "USER_NOT_FOUND",
        message: "User not found.",
      };
    }

    const nextRole = input.role ?? target.role;
    const nextIsActive = input.isActive ?? target.isActive;
    const roleChanged = nextRole !== target.role;
    const statusChanged = nextIsActive !== target.isActive;

    if (actor.id === target.id) {
      if (roleChanged && nextRole !== "platform_admin") {
        return {
          ok: false,
          code: "SELF_DEMOTION",
          message: "You cannot demote your own account.",
        };
      }
      if (statusChanged && !nextIsActive) {
        return {
          ok: false,
          code: "SELF_SUSPENSION",
          message: "You cannot suspend your own account.",
        };
      }
    }

    if (!roleChanged && !statusChanged) {
      return {
        ok: false,
        code: "NO_CHANGES",
        message: "No authorization changes to save.",
      };
    }

    if (
      target.role === "platform_admin" &&
      target.isActive &&
      (nextRole !== "platform_admin" || !nextIsActive)
    ) {
      const [adminCountRow] = await tx
        .select({ value: count() })
        .from(users)
        .where(
          and(eq(users.role, "platform_admin"), eq(users.isActive, true)),
        );

      if ((adminCountRow?.value ?? 0) <= 1) {
        return {
          ok: false,
          code: "LAST_ADMIN_REQUIRED",
          message: LAST_ADMIN_REQUIRED_MESSAGE,
        };
      }
    }

    const action: AdminAuditAction =
      roleChanged && statusChanged
        ? "role_and_status_changed"
        : roleChanged
          ? "role_changed"
          : !nextIsActive
            ? "account_suspended"
            : "account_reactivated";

    const [updatedUser] = await tx
      .update(users)
      .set({
        role: nextRole,
        isActive: nextIsActive,
        updatedAt: new Date(),
      })
      .where(eq(users.id, target.id))
      .returning(adminDirectoryUserColumns);

    const normalizedReason = input.reason?.trim() || null;

    const [auditLog] = await tx
      .insert(adminAuditLogs)
      .values({
        actorId: actor.id,
        targetUserId: target.id,
        action,
        previousRole: target.role,
        newRole: nextRole,
        previousIsActive: target.isActive,
        newIsActive: nextIsActive,
        reason: normalizedReason,
        actorNameSnapshot: actor.fullName,
        actorEmailSnapshot: actor.email,
        targetNameSnapshot: target.fullName,
        targetEmailSnapshot: target.email,
      })
      .returning();

    return {
      ok: true,
      user: updatedUser,
      auditLog,
    };
  });
}

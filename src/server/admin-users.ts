import type { NextRequest } from "next/server";
import { updateUserAuthorization } from "@/database/repositories/admin-audit-logs";
import type { AdminAuditAction, UserRole } from "@/database/schema";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";

export const UUID_RE = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export const VALID_ROLES = [
  "student",
  "club_organizer",
  "platform_admin",
] as const satisfies ReadonlyArray<UserRole>;

export const VALID_AUDIT_ACTIONS = [
  "role_changed",
  "account_suspended",
  "account_reactivated",
  "role_and_status_changed",
] as const satisfies ReadonlyArray<AdminAuditAction>;

export const ADMIN_USER_SORT_KEYS = [
  "createdAt",
  "updatedAt",
  "fullName",
  "email",
  "lastLoginAt",
  "role",
] as const;

export function isValidUserRole(value: unknown): value is UserRole {
  return (
    typeof value === "string" &&
    (VALID_ROLES as readonly string[]).includes(value)
  );
}

export function isValidAuditAction(value: unknown): value is AdminAuditAction {
  return (
    typeof value === "string" &&
    (VALID_AUDIT_ACTIONS as readonly string[]).includes(value)
  );
}

export function parsePositiveIntQuery(
  raw: string | null,
  field: string,
): { ok: true; value: number | undefined } | { ok: false; message: string } {
  if (raw === null || raw === "") {
    return { ok: true, value: undefined };
  }
  if (!/^\d+$/.test(raw)) {
    return { ok: false, message: `${field} must be a positive integer.` };
  }
  const parsed = Number(raw);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    return { ok: false, message: `${field} must be a positive integer.` };
  }
  return { ok: true, value: parsed };
}

export type ParsedAdminPatch = {
  role?: UserRole;
  isActive?: boolean;
  reason?: string | null;
};

export function parseAdminUserPatch(
  payload: unknown,
  mode: "full" | "role-only",
):
  | { ok: true; data: ParsedAdminPatch }
  | { ok: false; code: string; message: string } {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      message: "Provide a JSON object with valid authorization fields.",
    };
  }

  const record = payload as Record<string, unknown>;
  const keys = Object.keys(record);
  const allowedKeys =
    mode === "role-only"
      ? new Set(["role", "reason"])
      : new Set(["role", "isActive", "reason"]);

  for (const key of keys) {
    if (!allowedKeys.has(key)) {
      return {
        ok: false,
        code: "INVALID_PAYLOAD",
        message: `Unknown or unsupported field: ${key}.`,
      };
    }
  }

  const hasRole = "role" in record && record.role !== undefined;
  const hasIsActive = "isActive" in record && record.isActive !== undefined;

  if (mode === "role-only" && !hasRole) {
    return {
      ok: false,
      code: "INVALID_ROLE",
      message: "Choose student, club_organizer, or platform_admin.",
    };
  }

  if (mode === "full" && !hasRole && !hasIsActive) {
    return {
      ok: false,
      code: "EMPTY_PAYLOAD",
      message: "Provide role and/or isActive to update.",
    };
  }

  const parsed: ParsedAdminPatch = {};

  if (hasRole) {
    if (!isValidUserRole(record.role)) {
      return {
        ok: false,
        code: "INVALID_ROLE",
        message: "Choose student, club_organizer, or platform_admin.",
      };
    }
    parsed.role = record.role;
  }

  if (hasIsActive) {
    if (typeof record.isActive !== "boolean") {
      return {
        ok: false,
        code: "INVALID_STATUS",
        message: "isActive must be a boolean.",
      };
    }
    parsed.isActive = record.isActive;
  }

  if ("reason" in record && record.reason !== undefined) {
    if (record.reason === null) {
      parsed.reason = null;
    } else if (typeof record.reason !== "string") {
      return {
        ok: false,
        code: "INVALID_REASON",
        message: "Reason must be a string.",
      };
    } else {
      const trimmed = record.reason.trim();
      if (trimmed.length > 500) {
        return {
          ok: false,
          code: "INVALID_REASON",
          message: "Reason must be 500 characters or fewer.",
        };
      }
      parsed.reason = trimmed || null;
    }
  }

  return { ok: true, data: parsed };
}

export async function handleAdminUserPatch(
  request: NextRequest,
  id: string,
  mode: "full" | "role-only",
) {
  const access = await requireApiRole("platform_admin", request);
  if (access.response) return access.response;

  if (!UUID_RE.test(id)) {
    return privateJsonError(400, "INVALID_USER_ID", "Provide a valid user ID.");
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return privateJsonError(
      400,
      "INVALID_JSON",
      "Provide a valid JSON request body.",
    );
  }

  const parsed = parseAdminUserPatch(payload, mode);
  if (!parsed.ok) {
    return privateJsonError(400, parsed.code, parsed.message);
  }

  const result = await updateUserAuthorization({
    actorId: access.context.user.id,
    targetUserId: id,
    role: parsed.data.role,
    isActive: parsed.data.isActive,
    reason: parsed.data.reason,
    sessionCreatedAt: access.context.sessionCreatedAt,
  });

  if (!result.ok) {
    switch (result.code) {
      case "ACTOR_FORBIDDEN":
      case "ACTOR_SESSION_REVOKED":
        return privateJsonError(403, result.code, result.message);
      case "USER_NOT_FOUND":
        return privateJsonError(404, result.code, result.message);
      case "LAST_ADMIN_REQUIRED":
        return privateJsonError(409, result.code, result.message);
      case "SELF_DEMOTION":
      case "SELF_SUSPENSION":
      case "NO_CHANGES":
        return privateJsonError(400, result.code, result.message);
    }
  }

  return privateJsonOk({
    user: result.user,
    auditLog: result.auditLog,
  });
}

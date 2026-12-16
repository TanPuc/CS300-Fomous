import type { NextRequest } from "next/server";
import { forbidden, redirect } from "next/navigation";
import { getAuthContext, type AuthContext } from "@/lib/current-user";
import {
  hasRole,
  loginHref,
  logoutHref,
  type UserRoleRequirement,
} from "@/lib/rbac";
import { privateJsonError } from "@/server/http";

export function enforceBrowserSession(context: AuthContext, origin?: string) {
  if (context.status === "suspended") {
    redirect(logoutHref("/account-suspended", origin));
  }
  if (context.status === "revoked") {
    redirect(logoutHref("/session-expired", origin));
  }
}

async function authorize(minimum: UserRoleRequirement, request?: NextRequest) {
  const context = await getAuthContext(request);
  if (context.status === "guest") return { status: 401 as const };
  if (context.status === "suspended") {
    return {
      status: 403 as const,
      code: "ACCOUNT_SUSPENDED",
      message: "Your account has been suspended.",
      reason: "suspended" as const,
    };
  }
  if (context.status === "revoked") {
    return {
      status: 403 as const,
      code: "SESSION_REVOKED",
      message: "Your session is no longer valid. Please sign in again.",
      reason: "revoked" as const,
    };
  }
  if (context.status === "denied" || !hasRole(context.role, minimum)) {
    return {
      status: 403 as const,
      code: "FORBIDDEN",
      message: "You do not have permission to make this request.",
      reason: "denied" as const,
    };
  }
  return { status: 200 as const, context };
}

export async function requirePageRole(
  minimum: UserRoleRequirement,
  returnTo: string,
): Promise<Extract<AuthContext, { status: "active" }>> {
  const access = await authorize(minimum);
  if (access.status === 401) redirect(loginHref(returnTo));
  if (access.status === 403) {
    if (access.reason === "suspended") {
      redirect(logoutHref("/account-suspended"));
    }
    if (access.reason === "revoked") {
      redirect(logoutHref("/session-expired"));
    }
    forbidden();
  }
  return access.context;
}

export async function requireApiRole(
  minimum: UserRoleRequirement,
  request?: NextRequest,
) {
  const access = await authorize(minimum, request);
  if (access.status === 401) {
    return {
      response: privateJsonError(
        401,
        "UNAUTHORIZED",
        "Authentication required.",
      ),
    };
  }
  if (access.status === 403) {
    return {
      response: privateJsonError(403, access.code, access.message),
    };
  }
  return { context: access.context };
}

import { forbidden, redirect } from "next/navigation";
import { getAuthContext, type AuthContext } from "@/lib/current-user";
import { hasRole, loginHref, type UserRoleRequirement } from "@/lib/rbac";
import { jsonError } from "@/server/http";

async function authorize(minimum: UserRoleRequirement) {
  const context = await getAuthContext();
  if (context.status === "guest") return { status: 401 } as const;
  if (context.status === "denied" || !hasRole(context.role, minimum)) {
    return { status: 403 } as const;
  }
  return { status: 200, context } as const;
}

export async function requirePageRole(
  minimum: UserRoleRequirement,
  returnTo: string,
): Promise<Extract<AuthContext, { status: "active" }>> {
  const access = await authorize(minimum);
  if (access.status === 401) redirect(loginHref(returnTo));
  if (access.status === 403) forbidden();
  return access.context;
}

export async function requireApiRole(minimum: UserRoleRequirement) {
  const access = await authorize(minimum);
  if (access.status === 401) {
    return {
      response: jsonError(401, "UNAUTHORIZED", "Authentication required."),
    };
  }
  if (access.status === 403) {
    return {
      response: jsonError(
        403,
        "FORBIDDEN",
        "You do not have permission to make this request.",
      ),
    };
  }
  return { context: access.context };
}

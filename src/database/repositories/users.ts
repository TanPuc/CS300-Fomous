import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  isNotNull,
  isNull,
  or,
  type SQL,
} from "drizzle-orm";
import { db } from "../client";
import { hashPassword, verifyPassword } from "../auth/password";
import {
  users,
  type NewUser,
  type SafeUser,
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

const safeUserColumns = {
  id: users.id,
  email: users.email,
  fullName: users.fullName,
  avatarUrl: users.avatarUrl,
  role: users.role,
  emailVerifiedAt: users.emailVerifiedAt,
  lastLoginAt: users.lastLoginAt,
  isActive: users.isActive,
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
} as const;

export type CreateUserInput = Omit<NewUser, "passwordHash"> & {
  /**
   * Plaintext password hashed inside this repository. Omit for SSO-only
   * accounts, or pass null explicitly.
   */
  password?: string | null;
};

export type UpdateUserInput = Partial<
  Omit<CreateUserInput, "id" | "createdAt" | "updatedAt">
>;

export interface UserListFilters {
  search?: string;
  role?: UserRole;
  isActive?: boolean;
  emailVerified?: boolean;
  isSsoOnly?: boolean;
}

export type UserSortKey = "createdAt" | "updatedAt" | "fullName" | "email";

export type UserListInput = PaginationInput &
  SortInput<UserSortKey> &
  UserListFilters;

const userSortColumns = {
  createdAt: users.createdAt,
  updatedAt: users.updatedAt,
  fullName: users.fullName,
  email: users.email,
} as const;

export async function createUser(input: CreateUserInput): Promise<SafeUser> {
  const { password, ...values } = input;
  const passwordHash =
    password === undefined || password === null
      ? null
      : await hashPassword(password);

  const [created] = await db
    .insert(users)
    .values({ ...values, passwordHash })
    .returning(safeUserColumns);
  return created;
}

export async function findUserById(id: string): Promise<SafeUser | null> {
  const [user] = await db
    .select(safeUserColumns)
    .from(users)
    .where(eq(users.id, id))
    .limit(1);
  return user ?? null;
}

export async function findUserByEmail(email: string): Promise<SafeUser | null> {
  const [user] = await db
    .select(safeUserColumns)
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return user ?? null;
}

/**
 * Server-only credential lookup. Never expose this shape through an API.
 */
export async function findUserCredentialsByEmail(email: string) {
  const [user] = await db
    .select({
      id: users.id,
      email: users.email,
      passwordHash: users.passwordHash,
      isActive: users.isActive,
      role: users.role,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);
  return user ?? null;
}

/** Verify a login password without ever returning the stored hash. */
export async function verifyUserPassword(
  email: string,
  password: string,
): Promise<boolean> {
  const credentials = await findUserCredentialsByEmail(email);
  if (!credentials?.isActive) {
    return false;
  }
  return verifyPassword(password, credentials.passwordHash);
}

export async function listUsers(
  input: UserListInput = {},
): Promise<Paginated<SafeUser>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.search) {
    const pattern = `%${escapeLike(input.search)}%`;
    conditions.push(
      or(
        ilike(users.fullName, pattern),
        ilike(users.email, pattern),
      ) as SQL,
    );
  }
  if (input.role) {
    conditions.push(eq(users.role, input.role));
  }
  if (input.isActive !== undefined) {
    conditions.push(eq(users.isActive, input.isActive));
  }
  if (input.emailVerified !== undefined) {
    conditions.push(
      input.emailVerified
        ? isNotNull(users.emailVerifiedAt)
        : isNull(users.emailVerifiedAt),
    );
  }
  if (input.isSsoOnly !== undefined) {
    conditions.push(
      input.isSsoOnly
        ? isNull(users.passwordHash)
        : isNotNull(users.passwordHash),
    );
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    userSortColumns[input.sortBy as UserSortKey] ?? userSortColumns.createdAt;
  const order = input.sortOrder === "asc" ? asc(sortColumn) : desc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select(safeUserColumns)
      .from(users)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(users).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function updateUser(
  id: string,
  input: UpdateUserInput,
): Promise<SafeUser | null> {
  const { password, ...values } = input;
  const changes: Partial<NewUser> = { ...values };

  if (password !== undefined) {
    changes.passwordHash =
      password === null ? null : await hashPassword(password);
  }
  if (Object.keys(changes).length === 0) {
    return findUserById(id);
  }

  const [updated] = await db
    .update(users)
    .set(changes)
    .where(eq(users.id, id))
    .returning(safeUserColumns);
  return updated ?? null;
}

export async function deactivateUser(id: string): Promise<SafeUser | null> {
  return updateUser(id, { isActive: false });
}

export async function activateUser(id: string): Promise<SafeUser | null> {
  return updateUser(id, { isActive: true });
}

export async function hardDeleteUser(id: string): Promise<SafeUser | null> {
  const [deleted] = await db
    .delete(users)
    .where(eq(users.id, id))
    .returning(safeUserColumns);
  return deleted ?? null;
}

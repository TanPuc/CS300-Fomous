import { expect } from "vitest";
import {
  createClub,
  createClubMembership,
  createEvent,
  createUser,
  type CreateClubInput,
  type CreateUserInput,
} from "../repositories";

export const TEST_PASSWORD = "S3cure-Password!";

/** Extract the PostgreSQL SQLSTATE even when Drizzle wraps the driver error. */
export async function expectDatabaseError(
  promise: Promise<unknown>,
  expectedCode: string,
): Promise<void> {
  try {
    await promise;
  } catch (error) {
    const wrapped = error as {
      code?: string;
      cause?: { code?: string };
    };
    expect(wrapped.code ?? wrapped.cause?.code).toBe(expectedCode);
    return;
  }
  throw new Error(`Expected database error ${expectedCode}, but query succeeded`);
}

export function createAdmin(overrides: Partial<CreateUserInput> = {}) {
  return createUser({
    email: "admin@test.local",
    fullName: "Test Admin",
    role: "platform_admin",
    password: TEST_PASSWORD,
    ...overrides,
  });
}

export function createOrganizer(overrides: Partial<CreateUserInput> = {}) {
  return createUser({
    email: "organizer@test.local",
    fullName: "Test Organizer",
    role: "club_organizer",
    password: TEST_PASSWORD,
    ...overrides,
  });
}

export function createStudent(overrides: Partial<CreateUserInput> = {}) {
  return createUser({
    email: "student@test.local",
    fullName: "Test Student",
    role: "student",
    password: TEST_PASSWORD,
    ...overrides,
  });
}

export async function createVerifiedClub(
  createdBy: string,
  verifiedBy: string,
  overrides: Partial<CreateClubInput> = {},
) {
  return createClub({
    name: "Test Club",
    slug: "test-club",
    status: "verified",
    verifiedAt: new Date(),
    verifiedBy,
    createdBy,
    ...overrides,
  });
}

export async function createOrganizerWithClub() {
  const admin = await createAdmin();
  const organizer = await createOrganizer();
  const club = await createVerifiedClub(organizer.id, admin.id);
  const membership = await createClubMembership({
    clubId: club.id,
    userId: organizer.id,
    grantedBy: admin.id,
  });
  return { admin, organizer, club, membership };
}

export async function createDraftEvent(
  clubId: string,
  createdBy: string,
  overrides: Partial<Parameters<typeof createEvent>[0]> = {},
) {
  const start = new Date(Date.now() + 24 * 60 * 60 * 1000);
  const end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  return createEvent({
    slug: `event-${Math.random().toString(36).slice(2, 10)}`,
    title: "Test Event",
    clubId,
    createdBy,
    startAt: start,
    endAt: end,
    ...overrides,
  });
}

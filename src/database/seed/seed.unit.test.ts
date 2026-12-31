import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  closeDb: vi.fn(),
  findUserByEmail: vi.fn(),
  createUser: vi.fn(),
  updateUser: vi.fn(),
  findClubBySlug: vi.fn(),
  createClub: vi.fn(),
  verifyClub: vi.fn(),
  updateClub: vi.fn(),
  findClubMembership: vi.fn(),
  createClubMembership: vi.fn(),
  findTagBySlug: vi.fn(),
  createTag: vi.fn(),
  findEventBySlug: vi.fn(),
  createEvent: vi.fn(),
  cancelEvent: vi.fn(),
  findEventTag: vi.fn(),
  createEventTag: vi.fn(),
  listEventResources: vi.fn(),
  createEventResource: vi.fn(),
  upsertSubscription: vi.fn(),
  upsertTagSubscription: vi.fn(),
  findFeedFetchCheckpointByTime: vi.fn(),
  createFeedFetchCheckpoint: vi.fn(),
}));
vi.mock("dotenv", () => ({ default: { config: vi.fn() } }));
vi.mock("../client", () => ({ closeDb: mocks.closeDb }));
vi.mock("../repositories", () => mocks);

type Row = { id: string } & Record<string, unknown>;
const users = new Map<string, Row>();
const clubs = new Map<string, Row>();
const events = new Map<string, Row>();
const tags = new Map<string, Row>();
const memberships = new Set<string>();
const eventTags = new Set<string>();
const resources: Row[] = [];
const checkpoints = new Set<string>();

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  vi.stubEnv("DEFAULT_ADMIN_EMAIL", "admin@example.test");
  vi.spyOn(console, "log").mockImplementation(() => {});

  for (const directory of [users, clubs, events, tags, memberships, eventTags, checkpoints]) directory.clear();
  resources.length = 0;
  const persist = (directory: Map<string, Row>, key: string, fields: Record<string, unknown>) => {
    const row = { ...fields, id: key };
    directory.set(key, row);
    return row;
  };
  mocks.findUserByEmail.mockImplementation(async (email) => users.get(email));
  mocks.createUser.mockImplementation(async (fields) => persist(users, fields.email, fields));
  mocks.updateUser.mockImplementation(async (id, fields) => persist(users, id, { ...users.get(id), ...fields }));
  mocks.findClubBySlug.mockImplementation(async (slug) => clubs.get(slug));
  mocks.createClub.mockImplementation(async (fields) => persist(clubs, fields.slug, fields));
  mocks.verifyClub.mockImplementation(async (id) => persist(clubs, id, { ...clubs.get(id), status: "verified" }));
  mocks.updateClub.mockImplementation(async (id, fields) => persist(clubs, id, { ...clubs.get(id), ...fields }));
  mocks.findClubMembership.mockImplementation(async (clubId, userId) => memberships.has(`${clubId}/${userId}`));
  mocks.createClubMembership.mockImplementation(async ({ clubId, userId }) => memberships.add(`${clubId}/${userId}`));
  mocks.findTagBySlug.mockImplementation(async (slug) => tags.get(slug));
  mocks.createTag.mockImplementation(async (fields) => persist(tags, fields.slug, fields));
  mocks.findEventBySlug.mockImplementation(async (slug) => events.get(slug));
  mocks.createEvent.mockImplementation(async (fields) => persist(events, fields.slug, fields));
  mocks.cancelEvent.mockImplementation(async (id) => persist(events, id, { ...events.get(id), publicationStatus: "cancelled" }));
  mocks.findEventTag.mockImplementation(async (eventId, tagId) => eventTags.has(`${eventId}/${tagId}`));
  mocks.createEventTag.mockImplementation(async ({ eventId, tagId }) => eventTags.add(`${eventId}/${tagId}`));
  mocks.listEventResources.mockImplementation(async ({ eventId }) => ({ items: resources.filter((row) => row.eventId === eventId) }));
  mocks.createEventResource.mockImplementation(async (fields) => resources.push({ ...fields, id: String(resources.length + 1) }));
  mocks.findFeedFetchCheckpointByTime.mockImplementation(async (time) => checkpoints.has(time));
  mocks.createFeedFetchCheckpoint.mockImplementation(async ({ fetchTime }) => checkpoints.add(fetchTime));
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("development database seed", () => {
  it("populates a fresh fixture, repairs an existing club, and keeps subsequent runs idempotent", async () => {
    users.set("admin@example.test", { id: "admin@example.test", role: "student" });
    clubs.set("coding-club", { id: "coding-club", slug: "coding-club", status: "pending", category: null });
    await import("./seed");
    await vi.waitFor(() => expect(mocks.closeDb).toHaveBeenCalledOnce());
    expect(users.get("admin@example.test")?.role).toBe("platform_admin");
    expect(clubs.get("coding-club")).toMatchObject({ status: "verified", category: expect.any(String) });
    expect(new Set(Array.from(events.values(), (row) => row.publicationStatus))).toEqual(new Set(["draft", "published", "cancelled"]));
    expect(eventTags.size).toBeGreaterThan(0);
    expect(resources.length).toBeGreaterThan(0);
    expect(checkpoints).toEqual(new Set(["05:00", "12:00", "18:00"]));
    expect(mocks.upsertSubscription).toHaveBeenCalledWith(expect.objectContaining({ clubId: "coding-club" }));
    const createCounts = [
      mocks.createUser, mocks.createClub, mocks.createTag, mocks.createEvent, mocks.createEventTag,
      mocks.createClubMembership, mocks.createEventResource, mocks.createFeedFetchCheckpoint,
    ].map((create) => [create, create.mock.calls.length] as const);

    vi.resetModules();
    await import("./seed");
    await vi.waitFor(() => expect(mocks.closeDb).toHaveBeenCalledTimes(2));
    for (const [create, count] of createCounts) expect(create).toHaveBeenCalledTimes(count);
  });
});

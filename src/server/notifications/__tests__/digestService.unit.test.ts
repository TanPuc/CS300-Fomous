import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  claimEmailDigestRun: vi.fn(),
  reclaimEmailDigestRun: vi.fn(),
  completeEmailDigestRun: vi.fn(),
  failEmailDigestRun: vi.fn(),
  dispatchEmails: vi.fn(),
  buildEventDigestEmail: vi.fn(),
  summarizeLocation: vi.fn(),
  dbSelect: vi.fn(),
  dbUpdate: vi.fn(),
}));

vi.mock("@/database", () => ({
  claimEmailDigestRun: mocks.claimEmailDigestRun,
  reclaimEmailDigestRun: mocks.reclaimEmailDigestRun,
  completeEmailDigestRun: mocks.completeEmailDigestRun,
  failEmailDigestRun: mocks.failEmailDigestRun,
  clubs: { id: "clubs.id", name: "clubs.name", status: "clubs.status", deletedAt: "clubs.deleted_at" },
  events: {
    id: "events.id",
    clubId: "events.club_id",
    title: "events.title",
    slug: "events.slug",
    startAt: "events.start_at",
    locationName: "events.location_name",
    locationAddress: "events.location_address",
    meetingUrl: "events.meeting_url",
    drlPoints: "events.drl_points",
    drlCategory: "events.drl_category",
    publicationStatus: "events.publication_status",
    deletedAt: "events.deleted_at",
  },
  eventTags: {
    eventId: "event_tags.event_id",
    tagId: "event_tags.tag_id",
  },
  tags: {
    id: "tags.id",
    name: "tags.name",
    slug: "tags.slug",
    isActive: "tags.is_active",
  },
  userClubSubscriptions: {
    userId: "ucs.user_id",
    clubId: "ucs.club_id",
    notifyEmail: "ucs.notify_email",
  },
  userTagSubscriptions: {
    userId: "uts.user_id",
    tagId: "uts.tag_id",
    notifyEmail: "uts.notify_email",
  },
  users: {
    id: "users.id",
    email: "users.email",
    fullName: "users.full_name",
    isActive: "users.is_active",
    digestFrequency: "users.digest_frequency",
    digestDrlOnly: "users.digest_drl_only",
  },
}));

vi.mock("@/server/db", () => ({
  db: { select: mocks.dbSelect, update: mocks.dbUpdate },
}));

vi.mock("../emailService", () => ({
  buildEventDigestEmail: mocks.buildEventDigestEmail,
  dispatchEmails: mocks.dispatchEmails,
}));

vi.mock("../notificationService", () => ({
  summarizeLocation: mocks.summarizeLocation,
}));

import {
  buildDigestMessages,
  buildUserDigestPreview,
  getUserDigestPreferences,
  getDigestWindow,
  getIctDate,
  isWeeklyDigestDay,
  runEmailDigest,
  shouldReceiveDigest,
  updateUserDigestPreferences,
  type DigestSubscriber,
  type EligibleDigestEvent,
} from "../digestService";

const eventRows: EligibleDigestEvent[] = [
  {
    id: "e1",
    clubId: "c1",
    title: "Git Workshop",
    slug: "git-workshop",
    clubName: "Coding Club",
    startAt: new Date("2026-12-30T02:00:00Z"),
    locationSummary: "Hall A",
  },
  {
    id: "e2",
    clubId: "c2",
    title: "Career Fair",
    slug: "career-fair",
    clubName: "Career Club",
    startAt: new Date("2026-12-31T02:00:00Z"),
    locationSummary: "Online",
  },
];

function makeQuery(result: unknown) {
  const builder: Record<string, unknown> = {
    then: (resolve: (value: unknown) => void, reject?: (reason: unknown) => void) =>
      Promise.resolve(result).then(resolve, reject),
  };
  for (const method of ["from", "innerJoin", "where", "orderBy", "limit", "set"]) {
    builder[method] = vi.fn(() => builder);
  }
  return builder;
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.summarizeLocation.mockImplementation(() => "Hall A");
  mocks.buildEventDigestEmail.mockImplementation(({ events }: { events: EligibleDigestEvent[] }) => ({
    subject: `[Fomous Digest] ${events.length} upcoming campus events`,
    text: events.map((e) => e.title).join("\n"),
    html: `<p>${events.length} events</p>`,
  }));
  mocks.dispatchEmails.mockResolvedValue({
    recipientCount: 1,
    sentCount: 1,
    loggedCount: 0,
    failedCount: 0,
  });
  mocks.claimEmailDigestRun.mockResolvedValue({ id: "run-1", digestDate: "2026-12-28" });
  mocks.completeEmailDigestRun.mockResolvedValue({});
});

describe("digestService", () => {
  it("defaults missing preferences and applies a partial update without losing the DRL setting", async () => {
    mocks.dbSelect.mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([{ digestFrequency: "weekly", digestDrlOnly: true }]));
    await expect(getUserDigestPreferences("student-1")).resolves.toEqual({ frequency: "daily", drlOnly: false });
    const update = makeQuery([]);
    mocks.dbUpdate.mockReturnValue(update);
    await expect(updateUserDigestPreferences("student-1", { frequency: " OFF " }))
      .resolves.toEqual({ frequency: "off", drlOnly: true });
    expect(update.set).toHaveBeenCalledWith({ digestFrequency: "off", digestDrlOnly: true });
  });

  it("rejects an unsupported digest frequency without changing the user's preferences", async () => {
    mocks.dbSelect.mockReturnValueOnce(makeQuery([{ digestFrequency: "weekly", digestDrlOnly: false }]));
    await expect(updateUserDigestPreferences("student-1", { frequency: "hourly" })).rejects.toThrow("Choose daily, weekly, or off.");
    expect(mocks.dbUpdate).not.toHaveBeenCalled();
  });

  it("builds a deduplicated DRL preview across the user's enabled club and tag follows", async () => {
    const [clubWorkshop, unrelated] = eventRows;
    const tagWorkshop = { ...clubWorkshop, id: "tag-workshop", clubId: "c3", title: "Tag workshop", slug: "tag-workshop", drlPoints: 2 };
    const filtered = { ...unrelated, clubId: "c1", title: "No training points", drlPoints: 0 };
    mocks.dbSelect
      .mockReturnValueOnce(makeQuery([{ digestFrequency: "weekly", digestDrlOnly: true }]))
      .mockReturnValueOnce(makeQuery([{ clubId: "c1" }]))
      .mockReturnValueOnce(makeQuery([{ tagId: "tag-1" }]))
      .mockReturnValueOnce(makeQuery([clubWorkshop, tagWorkshop, filtered, { ...unrelated, id: "unfollowed", drlPoints: 5 }]))
      .mockReturnValueOnce(makeQuery([{ fullName: "Alex Student" }]))
      .mockReturnValueOnce(makeQuery([
        { eventId: clubWorkshop.id, tagId: "tag-1", tagName: "Workshop", tagSlug: "workshop" },
        { eventId: clubWorkshop.id, tagId: "drl", tagName: "ĐRL", tagSlug: "drl" },
        { eventId: tagWorkshop.id, tagId: "tag-1", tagName: "Workshop", tagSlug: "workshop" },
      ]));
    const preview = await buildUserDigestPreview("student-1", new Date("2026-12-28T02:00:00Z"));
    expect(preview.preferences).toEqual({ frequency: "weekly", drlOnly: true });
    expect(preview.matchingEventCount).toBe(2);
    expect(preview.events).toMatchObject([
      { id: clubWorkshop.id, hasDrl: true, tagNames: ["Workshop", "ĐRL"] },
      { id: tagWorkshop.id, hasDrl: true, tagNames: ["Workshop"] },
    ]);
    expect(preview.text).toBe("Git Workshop\nTag workshop");
    expect(mocks.buildEventDigestEmail).toHaveBeenCalledWith(expect.objectContaining({ recipientName: "Alex Student" }));
    expect(mocks.dispatchEmails).not.toHaveBeenCalled();
  });

  it("computes the ICT date and 7-day lookahead window", () => {
    expect(getIctDate(new Date("2026-12-28T17:30:00Z"))).toBe("2026-12-29");
    const start = new Date("2026-12-28T00:00:00+07:00");
    const window = getDigestWindow(start);
    expect(window.start).toEqual(start);
    expect(window.end.getTime() - window.start.getTime()).toBe(7 * 86_400_000);
  });

  it("groups events per user, dedupes by event id, and skips empty digests", () => {
    const subscribers: DigestSubscriber[] = [
      { userId: "u1", email: " Student@hcmus.edu.vn ", fullName: "Student", clubId: "c1" },
      { userId: "u1", email: "student@hcmus.edu.vn", fullName: "Student", clubId: "c2" },
      { userId: "u2", email: "other@hcmus.edu.vn", fullName: null, clubId: "c3" },
    ];
    const messages = buildDigestMessages(subscribers, eventRows);
    expect(messages).toHaveLength(1);
    expect(messages[0]).toMatchObject({
      recipientUserId: "u1",
      recipientEmail: "student@hcmus.edu.vn",
      templateType: "event_digest",
    });
    expect(messages[0].text).toBe("Git Workshop\nCareer Fair");
    expect(mocks.buildEventDigestEmail).toHaveBeenCalledTimes(1);
  });

  it("returns skipped without sending when the ICT date was already claimed", async () => {
    mocks.claimEmailDigestRun.mockResolvedValue(null);
    const result = await runEmailDigest({ now: new Date("2026-12-28T02:00:00Z") });
    expect(result.skipped).toBe(true);
    expect(mocks.dispatchEmails).not.toHaveBeenCalled();
    expect(mocks.reclaimEmailDigestRun).not.toHaveBeenCalled();
  });

  it("runs a digest end-to-end and records the summary", async () => {
    mocks.dbSelect
      .mockReturnValueOnce(makeQuery([
        {
          id: "e1",
          clubId: "c1",
          title: "Git Workshop",
          slug: "git-workshop",
          startAt: eventRows[0].startAt,
          locationName: "Hall A",
          locationAddress: null,
          meetingUrl: null,
          drlPoints: null,
          drlCategory: null,
          clubName: "Coding Club",
        },
      ]))
      .mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([
        { userId: "u1", email: "student@fomous.local", fullName: "Student", clubId: "c1", digestFrequency: "daily", digestDrlOnly: false },
      ]));

    const result = await runEmailDigest({ now: new Date("2026-12-28T02:00:00Z") });
    expect(result).toEqual({
      digestDate: "2026-12-28",
      skipped: false,
      recipientCount: 1,
      sentCount: 1,
      loggedCount: 0,
      failedCount: 0,
    });
    expect(mocks.dispatchEmails).toHaveBeenCalledTimes(1);
    expect(mocks.dispatchEmails.mock.calls[0][0][0]).toMatchObject({
      recipientEmail: "student@fomous.local",
      templateType: "event_digest",
    });
    expect(mocks.completeEmailDigestRun).toHaveBeenCalledWith("run-1", {
      recipientCount: 1,
      sentCount: 1,
      loggedCount: 0,
      failedCount: 0,
    });
    expect(mocks.failEmailDigestRun).not.toHaveBeenCalled();
  });

  it("marks the run failed and rethrows when dispatch throws", async () => {
    mocks.dbSelect
      .mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([]));
    mocks.dispatchEmails.mockRejectedValue(new Error("SMTP down"));

    await expect(runEmailDigest()).rejects.toThrow("SMTP down");
    expect(mocks.failEmailDigestRun).toHaveBeenCalledWith("run-1", "SMTP down");
    expect(mocks.completeEmailDigestRun).not.toHaveBeenCalled();
  });

  it("reclaims an existing run when force is set", async () => {
    const digestDate = "2026-12-28";
    const now = new Date(`${digestDate}T09:00:00+07:00`);
    mocks.claimEmailDigestRun.mockResolvedValue(null);
    mocks.reclaimEmailDigestRun.mockResolvedValue({ id: "run-1", digestDate });
    mocks.dispatchEmails.mockResolvedValue({
      recipientCount: 0,
      sentCount: 0,
      loggedCount: 0,
      failedCount: 0,
    });
    mocks.dbSelect
      .mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([]));

    const result = await runEmailDigest({ force: true, now });
    expect(result.skipped).toBe(false);
    expect(mocks.reclaimEmailDigestRun).toHaveBeenCalledWith(digestDate);
    expect(mocks.completeEmailDigestRun).toHaveBeenCalledWith("run-1", {
      recipientCount: 0,
      sentCount: 0,
      loggedCount: 0,
      failedCount: 0,
    });
  });

  it("enforces daily, Monday-only weekly, and off schedules in Asia/Ho_Chi_Minh", () => {
    const mondayIct = new Date("2026-12-28T00:00:00+07:00");
    const tuesdayIct = new Date("2026-12-29T00:00:00+07:00");

    expect(isWeeklyDigestDay(mondayIct)).toBe(true);
    expect(isWeeklyDigestDay(tuesdayIct)).toBe(false);

    expect(shouldReceiveDigest("daily", mondayIct)).toBe(true);
    expect(shouldReceiveDigest("daily", tuesdayIct)).toBe(true);
    expect(shouldReceiveDigest("weekly", mondayIct)).toBe(true);
    expect(shouldReceiveDigest("weekly", tuesdayIct)).toBe(false);
    expect(shouldReceiveDigest("off", mondayIct)).toBe(false);
    expect(shouldReceiveDigest("off", tuesdayIct)).toBe(false);
  });

  it("skips weekly subscribers on non-Monday ICT dates and honors drlOnly", async () => {
    const tuesdayIct = new Date("2026-12-29T00:00:00+07:00");
    mocks.dbSelect
      .mockReturnValueOnce(makeQuery([
        {
          id: "e1",
          clubId: "c1",
          title: "Non-DRL Talk",
          slug: "non-drl-talk",
          startAt: new Date("2026-12-30T02:00:00Z"),
          locationName: "Hall A",
          locationAddress: null,
          meetingUrl: null,
          drlPoints: null,
          drlCategory: null,
          clubName: "Coding Club",
        },
        {
          id: "e2",
          clubId: "c1",
          title: "DRL Lab",
          slug: "drl-lab",
          startAt: new Date("2026-12-31T02:00:00Z"),
          locationName: "Hall B",
          locationAddress: null,
          meetingUrl: null,
          drlPoints: 5,
          drlCategory: "3.1",
          clubName: "Coding Club",
        },
      ]))
      .mockReturnValueOnce(makeQuery([]))
      .mockReturnValueOnce(makeQuery([
        {
          userId: "u-weekly",
          email: "weekly@fomous.local",
          fullName: "Weekly User",
          clubId: "c1",
          digestFrequency: "weekly",
          digestDrlOnly: false,
        },
        {
          userId: "u-off",
          email: "off@fomous.local",
          fullName: "Off User",
          clubId: "c1",
          digestFrequency: "off",
          digestDrlOnly: false,
        },
        {
          userId: "u-daily-drl",
          email: "daily-drl@fomous.local",
          fullName: "Daily DRL User",
          clubId: "c1",
          digestFrequency: "daily",
          digestDrlOnly: true,
        },
      ]));

    await runEmailDigest({ now: tuesdayIct });
    const sent = mocks.dispatchEmails.mock.calls[0][0];
    expect(sent).toHaveLength(1);
    expect(sent[0].recipientEmail).toBe("daily-drl@fomous.local");
    expect(sent[0].text).toBe("DRL Lab");
  });
});

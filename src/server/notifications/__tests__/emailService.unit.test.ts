import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  createEmailDeliveries: vi.fn(),
  sendMail: vi.fn(),
  createTransport: vi.fn(),
}));

vi.mock("@/database", () => ({
  createEmailDeliveries: mocks.createEmailDeliveries,
}));

vi.mock("nodemailer", () => ({
  default: {
    createTransport: mocks.createTransport,
  },
}));

import {
  buildAdminEventModerationEmail,
  buildClubAnnouncementEmail,
  buildClubMemberAddedEmail,
  buildClubStatusEmail,
  buildEventDigestEmail,
  buildEventCancelledEmail,
  buildEventPublishedEmail,
  buildEventUpdatedEmail,
  dispatchEmails,
  escapeHtml,
} from "@/server/notifications/emailService";

beforeEach(() => {
  vi.resetAllMocks();
  delete process.env.SMTP_HOST;
  delete process.env.SMTP_USER;
  delete process.env.SMTP_PASS;
  mocks.createEmailDeliveries.mockResolvedValue([]);
  mocks.createTransport.mockReturnValue({ sendMail: mocks.sendMail });
});

describe("emailService", () => {
  it("escapes HTML in UC16 admin moderation emails and includes the reason", () => {
    const email = buildAdminEventModerationEmail({
      action: "removed",
      eventTitle: "Hackathon <2026>",
      clubName: "Coding & AI Club",
      actorName: "Admin User",
      reason: 'Contains "unapproved" link & spam',
    });

    expect(email.subject).toContain("Hackathon <2026>");
    expect(email.text).toContain('Contains "unapproved" link & spam');
    expect(email.html).toContain("Hackathon &lt;2026&gt;");
    expect(email.html).toContain(
      "Contains &quot;unapproved&quot; link &amp; spam",
    );
    expect(escapeHtml("<b>x</b>")).toBe("&lt;b&gt;x&lt;/b&gt;");
  });

  it("deduplicates recipients and logs to email_deliveries when SMTP_HOST is unset", async () => {
    const summary = await dispatchEmails([
      {
        recipientUserId: "u1",
        recipientEmail: "Org@hcmus.edu.vn",
        recipientName: "Org One",
        subject: "Event removed",
        text: "Reason: policy",
        html: "<p>Reason: policy</p>",
        templateType: "admin_event_removed_uc16",
        clubId: "c1",
      },
      {
        recipientUserId: "u1",
        recipientEmail: "org@hcmus.edu.vn",
        recipientName: "Org One",
        subject: "Event removed",
        text: "Reason: policy",
        html: "<p>Reason: policy</p>",
        templateType: "admin_event_removed_uc16",
        clubId: "c1",
      },
    ]);

    expect(summary).toEqual({
      recipientCount: 1,
      sentCount: 0,
      loggedCount: 1,
      failedCount: 0,
    });
    expect(mocks.createTransport).not.toHaveBeenCalled();
    expect(mocks.createEmailDeliveries).toHaveBeenCalledTimes(1);
    expect(mocks.createEmailDeliveries.mock.calls[0][0][0]).toMatchObject({
      recipientEmail: "org@hcmus.edu.vn",
      status: "logged",
    });
  });

  it("sends via SMTP when configured and catches SMTP errors without throwing", async () => {
    process.env.SMTP_HOST = "smtp.test.local";
    mocks.sendMail
      .mockResolvedValueOnce({ messageId: "msg-1" })
      .mockRejectedValueOnce(new Error("SMTP timeout"));

    const summary = await dispatchEmails([
      {
        recipientEmail: "one@hcmus.edu.vn",
        subject: "Notice",
        text: "Body 1",
        html: "<p>Body 1</p>",
        templateType: "club_announcement",
      },
      {
        recipientEmail: "two@hcmus.edu.vn",
        subject: "Notice",
        text: "Body 2",
        html: "<p>Body 2</p>",
        templateType: "club_announcement",
      },
    ]);

    expect(summary).toEqual({
      recipientCount: 2,
      sentCount: 1,
      loggedCount: 0,
      failedCount: 1,
    });
    expect(mocks.createEmailDeliveries).toHaveBeenCalledTimes(1);
  });

  it("returns zeros on empty/invalid email batches without calling nodemailer or DB", async () => {
    expect(await dispatchEmails([])).toEqual({
      recipientCount: 0,
      sentCount: 0,
      loggedCount: 0,
      failedCount: 0,
    });

    const invalidOnly = await dispatchEmails([
      {
        recipientEmail: "   ",
        subject: "X",
        text: "Y",
        html: "<p>Y</p>",
        templateType: "t",
      },
      {
        recipientEmail: "not-an-email",
        subject: "X",
        text: "Y",
        html: "<p>Y</p>",
        templateType: "t",
      },
    ]);
    expect(invalidOnly).toEqual({
      recipientCount: 0,
      sentCount: 0,
      loggedCount: 0,
      failedCount: 0,
    });
    expect(mocks.createEmailDeliveries).not.toHaveBeenCalled();
  });

  it("renders club governance, lifecycle, welcome, and announcement email templates safely", () => {
    const suspended = buildClubStatusEmail({
      action: "suspended",
      clubName: "AI & Data Club",
      clubId: "club-1",
      actorName: "Admin",
      reason: "Policy <review>",
    });
    expect(suspended.subject).toContain("Club suspended: AI & Data Club");
    expect(suspended.text).toContain("Suspension Reason");
    expect(suspended.html).toContain("Policy &lt;review&gt;");
    expect(suspended.text).toContain("/organizer/clubs/club-1");

    const rejected = buildClubStatusEmail({
      action: "rejected",
      clubName: "Draft Club",
      clubId: "club-2",
      actorName: "Admin",
      reason: "Missing charter",
    });
    expect(rejected.text).toContain("/organizer?section=clubs");

    const published = buildEventPublishedEmail({
      eventTitle: "Git Bootcamp",
      eventSlug: "git-bootcamp",
      clubName: "IT Club",
      startAt: new Date("2026-12-20T09:00:00Z"),
      endAt: new Date("2026-12-20T11:00:00Z"),
      locationSummary: "Hall I",
      tags: ["Workshop", "DRL"],
    });
    expect(published.subject).toBe("[IT Club] New Event: Git Bootcamp");
    expect(published.text).toContain("Tags: Workshop, DRL");
    expect(published.text).toContain("/events/git-bootcamp");

    const updated = buildEventUpdatedEmail({
      eventTitle: "Git Bootcamp",
      eventSlug: "git-bootcamp",
      clubName: "IT Club",
      startAt: new Date("2026-12-21T09:00:00Z"),
      endAt: new Date("2026-12-21T11:00:00Z"),
      locationSummary: "Online",
    });
    expect(updated.subject).toContain("Schedule/Location Updated");

    const cancelled = buildEventCancelledEmail({
      eventTitle: "Git Bootcamp",
      clubName: "IT Club",
      startAt: new Date("2026-12-21T09:00:00Z"),
      reason: "Room unavailable",
    });
    expect(cancelled.subject).toContain("Event Cancelled");
    expect(cancelled.text).toContain("Room unavailable");

    const welcome = buildClubMemberAddedEmail({
      clubName: "IT Club",
      clubSlug: "it-club",
      addedByName: "President",
      memberTitle: "Mentor",
    });
    expect(welcome.subject).toBe("Welcome to IT Club on Fomous");
    expect(welcome.text).toContain("Role / Title: Mentor");
    expect(welcome.text).toContain("/clubs/it-club");

    const announcement = buildClubAnnouncementEmail({
      clubName: "IT Club",
      senderName: "President",
      subject: "Venue Shift",
      message: "Bring laptops.",
      eventTitle: "Git Bootcamp",
      eventSlug: "git-bootcamp",
      eventStartAt: new Date("2026-12-21T09:00:00Z"),
      locationSummary: "Lab E",
    });
    expect(announcement.subject).toBe("[IT Club] Venue Shift");
    expect(announcement.text).toContain("Related Event: Git Bootcamp");
    expect(announcement.text).toContain("/events/git-bootcamp");
  });

  it("renders a grouped event digest with escaped fields and per-event links", () => {
    const digest = buildEventDigestEmail({
      recipientName: "Minh <Student>",
      events: [
        {
          id: "e1",
          title: "AI & Data <Bootcamp>",
          slug: "ai-bootcamp",
          clubName: "Coding & AI Club",
          startAt: new Date("2026-12-29T02:00:00Z"), // 09:00 ICT
          locationSummary: "Hall A · 1st floor",
        },
        {
          id: "e2",
          title: "Career Q&A",
          slug: "career-qa",
          clubName: "Career Club",
          startAt: new Date("2026-12-29T05:00:00Z"), // 12:00 ICT
          locationSummary: "Online",
        },
      ],
    });

    expect(digest.subject).toBe("[Fomous Digest] 2 upcoming campus events");
    expect(digest.text).toContain("Hi Minh <Student>,");
    expect(digest.text).toContain("AI & Data <Bootcamp> (Coding & AI Club)");
    expect(digest.text).toContain("/events/ai-bootcamp");
    expect(digest.text).toContain("/events/career-qa");
    expect(digest.html).toContain("AI &amp; Data &lt;Bootcamp&gt;");
    expect(digest.html).toContain("Minh &lt;Student&gt;");
    expect(digest.html).toContain("/events/ai-bootcamp");
    expect(digest.html.indexOf("AI &amp; Data")).toBeLessThan(
      digest.html.indexOf("Career Q&amp;A"),
    );
    expect(digest.text).toContain("Browse All Events");
  });
});

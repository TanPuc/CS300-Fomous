import { describe, expect, it } from "vitest";
import {
  slugifyClubName,
  validateAnnouncementInput,
  validateClubInput,
  validateClubMemberInput,
  validateModerationReason,
} from "@/lib/clubs/validation";

describe("club validation helpers", () => {
  it("slugifies Vietnamese club names cleanly", () => {
    expect(slugifyClubName("Câu lạc bộ Công nghệ HCMUS")).toBe(
      "cau-lac-bo-cong-nghe-hcmus",
    );
    expect(slugifyClubName("   ")).toBe("club");
  });

  it("validates club profile inputs and rejects unsafe URLs", () => {
    const bad = validateClubInput({
      name: "A",
      slug: "Bad Slug!",
      websiteUrl: "http://insecure.example",
      contactEmail: "not-an-email",
      feedSource: "ftp://bad.example",
    });
    expect(bad.valid).toBe(false);
    if (!bad.valid) {
      expect(bad.errors.name).toBeDefined();
      expect(bad.errors.slug).toBeDefined();
      expect(bad.errors.websiteUrl).toBeDefined();
      expect(bad.errors.contactEmail).toBeDefined();
      expect(bad.errors.feedSource).toBeDefined();
    }

    const ok = validateClubInput({
      name: "  AI Innovation Club  ",
      slug: "ai-innovation-club",
      category: "Technology",
      websiteUrl: "https://ai.hcmus.edu.vn",
      contactEmail: "AI@HCMUS.EDU.VN",
      logoUrl: "/api/media/6bfa812d-9ca0-4bd8-8cb5-55add47c9178",
    });
    expect(ok.valid).toBe(true);
    if (ok.valid) {
      expect(ok.normalized.name).toBe("AI Innovation Club");
      expect(ok.normalized.contactEmail).toBe("ai@hcmus.edu.vn");
    }
  });

  it("enforces moderation reason requirement and length", () => {
    expect(validateModerationReason("   ", true).valid).toBe(false);
    expect(validateModerationReason("   ", false)).toEqual({
      valid: true,
      reason: null,
    });
    expect(validateModerationReason("x".repeat(501), true).valid).toBe(false);
    expect(validateModerationReason("Policy violation", true)).toEqual({
      valid: true,
      reason: "Policy violation",
    });
  });

  it("validates member metadata and manual announcement audience rules", () => {
    expect(
      validateClubMemberInput({ memberTitle: "x".repeat(101) }).valid,
    ).toBe(false);

    const missingEventForRegistrants = validateAnnouncementInput({
      subject: "Room update",
      message: "Moved to Hall I",
      audiences: ["registrants"],
      eventId: null,
    });
    expect(missingEventForRegistrants.valid).toBe(false);

    const okAnnouncement = validateAnnouncementInput({
      subject: "Room update",
      message: "Moved to Hall I",
      audiences: ["members", "subscribers", "members"],
      eventId: null,
    });
    expect(okAnnouncement.valid).toBe(true);
    if (okAnnouncement.valid) {
      expect(okAnnouncement.normalized.audiences).toEqual([
        "members",
        "subscribers",
      ]);
    }
  });
});

import { describe, expect, it } from "vitest";
import {
  ALL_DRL_CODES,
  DRL_SECTIONS,
  formatDrlBadgeText,
  getDrlSectionForCode,
  getDrlSubcategory,
  validateDrlSelection,
} from "../drl";
import {
  escapeCsvCell,
  isValidBannerUrl,
  isValidHttpsUrl,
  slugifyEventTitle,
  validateEventFormPayload,
  validateEventResourceInput,
  validateMediaFileMeta,
} from "../validation";

describe("HCMUS Decision 1028/QD-KHTN DRL classification", () => {
  it("contains all 5 sections and every official subcategory code", () => {
    expect(DRL_SECTIONS).toHaveLength(5);
    expect(ALL_DRL_CODES).toContain("1.9");
    expect(ALL_DRL_CODES).toContain("3.1");
    expect(ALL_DRL_CODES).toContain("3.14");
    expect(ALL_DRL_CODES).toContain("4.3");
    expect(ALL_DRL_CODES).toContain("5.11");
  });

  it("validates subcategory points against the parent section cap", () => {
    expect(getDrlSectionForCode("3.1")?.maxSectionPoints).toBe(25);
    expect(getDrlSubcategory("3.1")?.pointOptions).toHaveLength(2);
    expect(validateDrlSelection("3.1", 10)).toEqual({ valid: true });
    expect(validateDrlSelection("2.1", 21).valid).toBe(false);
    expect(validateDrlSelection("9.9", 5).valid).toBe(false);
    expect(validateDrlSelection("1.9", 0).valid).toBe(false);
    expect(formatDrlBadgeText("3.1", 10)).toBe("DRL · 3.1 (+10)");
  });
});

describe("Event validation helpers", () => {
  it("enforces strict HTTPS URLs and valid internal media URLs", () => {
    expect(isValidHttpsUrl("https://meet.google.com/abc-defg-hij")).toBe(true);
    expect(isValidHttpsUrl("http://meet.google.com/abc")).toBe(false);
    expect(isValidHttpsUrl("javascript:alert(1)")).toBe(false);
    expect(isValidHttpsUrl("not a url")).toBe(false);

    expect(
      isValidBannerUrl("/api/media/6bfa812d-9ca0-4bd8-8cb5-55add47c9178"),
    ).toBe(true);
    expect(isValidBannerUrl("https://cdn.example.com/banner.webp")).toBe(true);
    expect(isValidBannerUrl("http://cdn.example.com/banner.webp")).toBe(false);
  });

  it("validates banner and PDF upload metadata", () => {
    expect(
      validateMediaFileMeta({
        purpose: "event_banner",
        mimeType: "image/webp",
        sizeBytes: 1024 * 500,
      }).valid,
    ).toBe(true);

    expect(
      validateMediaFileMeta({
        purpose: "event_banner",
        mimeType: "image/gif",
        sizeBytes: 1024,
      }).valid,
    ).toBe(false);

    expect(
      validateMediaFileMeta({
        purpose: "event_banner",
        mimeType: "image/png",
        sizeBytes: 6 * 1024 * 1024,
      }).valid,
    ).toBe(false);

    expect(
      validateMediaFileMeta({
        purpose: "event_slide",
        mimeType: "application/pdf",
        sizeBytes: 8 * 1024 * 1024,
      }).valid,
    ).toBe(true);

    expect(
      validateMediaFileMeta({
        purpose: "event_slide",
        mimeType: "application/pdf",
        sizeBytes: 12 * 1024 * 1024,
      }).valid,
    ).toBe(false);
  });

  it("slugifies Vietnamese event titles cleanly", () => {
    expect(slugifyEventTitle("Hội thảo Điểm Rèn Luyện 2026!")).toBe(
      "hoi-thao-diem-ren-luyen-2026",
    );
    expect(slugifyEventTitle("   ")).toBe("event");
  });

  it("validates draft vs publish event form rules", () => {
    const now = new Date("2026-12-15T08:00:00Z");
    const futureStart = "2026-12-20T09:00:00Z";
    const futureEnd = "2026-12-20T11:30:00Z";

    // Minimal draft succeeds
    const draftOk = validateEventFormPayload(
      {
        title: "Internal Draft",
        clubId: "club-1",
        startAt: futureStart,
        endAt: futureEnd,
      },
      { mode: "draft", requireClub: true, now },
    );
    expect(draftOk.valid).toBe(true);

    // End before start fails
    const badDates = validateEventFormPayload(
      {
        title: "Bad Dates",
        clubId: "club-1",
        startAt: futureEnd,
        endAt: futureStart,
      },
      { mode: "draft", requireClub: true, now },
    );
    expect(badDates.valid).toBe(false);
    expect(badDates.errors.endAt).toBeDefined();

    // Deadline after start fails
    const badDeadline = validateEventFormPayload(
      {
        title: "Bad Deadline",
        clubId: "club-1",
        startAt: futureStart,
        endAt: futureEnd,
        registrationDeadline: futureEnd,
      },
      { mode: "draft", requireClub: true, now },
    );
    expect(badDeadline.valid).toBe(false);
    expect(badDeadline.errors.registrationDeadline).toBeDefined();

    // Publish requires description, tags, venue/link, future start
    const publishMissing = validateEventFormPayload(
      {
        title: "Publish Check",
        clubId: "club-1",
        format: "Online",
        startAt: "2026-12-10T09:00:00Z",
        endAt: "2026-12-10T11:00:00Z",
        meetingUrl: "http://insecure.example.com",
      },
      { mode: "publish", requireClub: true, now },
    );
    expect(publishMissing.valid).toBe(false);
    expect(publishMissing.errors.startAt).toBeDefined();
    expect(publishMissing.errors.description).toBeDefined();
    expect(publishMissing.errors.meetingUrl).toBeDefined();
    expect(publishMissing.errors.tagIds).toBeDefined();
  });

  it("validates event resources and neutralizes CSV formula injection", () => {
    expect(
      validateEventResourceInput({
        resourceType: "slides",
        title: "Deck",
        url: "/api/media/6bfa812d-9ca0-4bd8-8cb5-55add47c9178",
      }).valid,
    ).toBe(true);
    expect(
      validateEventResourceInput({
        resourceType: "link",
        title: "Bad",
        url: "javascript:alert(1)",
      }).valid,
    ).toBe(false);

    expect(escapeCsvCell("=CMD()")).toBe("'=CMD()");
    expect(escapeCsvCell("+1234")).toBe("'+1234");
    expect(escapeCsvCell('Nguyen, "Van A"')).toBe('"Nguyen, ""Van A"""');
  });
});

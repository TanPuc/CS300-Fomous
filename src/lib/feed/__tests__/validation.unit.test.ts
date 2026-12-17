import { describe, expect, it } from "vitest";
import {
  buildPreviewEventDetail,
  buildPreviewEventSummary,
  evaluateFeedReadiness,
  localInputToIso,
  toDatetimeLocalValue,
} from "../validation";

describe("evaluateFeedReadiness", () => {
  it("reports missing required fields and non-event flags", () => {
    const res = evaluateFeedReadiness({
      isEvent: false,
      title: "   ",
      startAt: null,
      endAt: null,
    });
    expect(res.isReady).toBe(false);
    expect(res.issues.map((i) => i.code)).toEqual([
      "non_event",
      "missing_title",
      "missing_start",
      "missing_end",
    ]);
  });

  it("rejects end_at <= start_at and deadline > start_at", () => {
    const res = evaluateFeedReadiness({
      isEvent: true,
      title: "Hội thảo AI",
      startAt: "2026-12-20T09:00:00+07:00",
      endAt: "2026-12-20T08:00:00+07:00",
      registrationDeadline: "2026-12-21T09:00:00+07:00",
    });
    expect(res.isReady).toBe(false);
    expect(res.fieldErrors.endAt).toContain("after");
    expect(res.fieldErrors.registrationDeadline).toContain("on or before");
  });

  it("rejects non-https URLs and invalid DRL selections", () => {
    const res = evaluateFeedReadiness({
      isEvent: true,
      title: "Hội thảo AI",
      startAt: "2026-12-20T09:00:00+07:00",
      endAt: "2026-12-20T11:00:00+07:00",
      bannerUrl: "http://insecure.example/poster.png",
      registrationUrl: "javascript:alert(1)",
      drlCategory: "2.1",
      drlPoints: 99,
    });
    expect(res.isReady).toBe(false);
    expect(res.fieldErrors.bannerUrl).toBeDefined();
    expect(res.fieldErrors.registrationUrl).toBeDefined();
    expect(res.fieldErrors.drlPoints).toBeDefined();
  });

  it("passes valid event with optional DRL and internal media URL", () => {
    const res = evaluateFeedReadiness({
      isEvent: true,
      title: "Workshop Python & Bio",
      bannerUrl: "https://fbb.hcmus.edu.vn/poster.png",
      startAt: "2026-12-20T09:00:00+07:00",
      endAt: "2026-12-20T11:30:00+07:00",
      registrationDeadline: "2026-12-19T23:59:00+07:00",
      registrationUrl: "https://forms.gle/abc",
      drlCategory: "2.1",
      drlPoints: 3,
      capacity: 120,
    });
    expect(res.isReady).toBe(true);
    expect(res.issues).toHaveLength(0);
  });
});

describe("preview builders and timezone conversions", () => {
  it("converts Asia/Ho_Chi_Minh local datetime strings round-trip", () => {
    const iso = localInputToIso("2026-12-24T08:30");
    expect(iso).toBeTruthy();
    expect(toDatetimeLocalValue(iso)).toBe("2026-12-24T08:30");
  });

  it("builds summary and detail previews safely even when dates are empty", () => {
    const draft = {
      isEvent: true,
      eventType: "seminar",
      title: "Seminar Sinh học",
      description: "First paragraph.\n\nSecond paragraph.",
      bannerUrl: "https://fbb.hcmus.edu.vn/poster.jpg",
      startAt: "",
      endAt: "",
      registrationDeadline: "",
      locationName: "Hall I",
      locationAddress: "227 NVC",
      meetingUrl: "https://meet.google.com/abc",
      registrationUrl: "https://forms.gle/xyz",
      clubId: "",
      tagIds: ["t1"],
      capacity: "80",
      drlCategory: "2.1" as const,
      drlPoints: "3",
    };

    const summary = buildPreviewEventSummary(draft, {
      id: "ext-1",
      clubs: [],
      tags: [{ id: "t1", name: "Seminar", slug: "seminar", color: null }],
      eventType: "seminar",
    });

    expect(summary.format).toBe("Hybrid");
    expect(summary.hasDrl).toBe(true);
    expect(summary.slug).toBe("seminar-sinh-hoc");

    const detail = buildPreviewEventDetail(draft, {
      id: "ext-1",
      clubs: [],
      tags: [{ id: "t1", name: "Seminar", slug: "seminar", color: null }],
      createdAt: "2026-12-16T00:00:00.000Z",
      updatedAt: "2026-12-16T00:00:00.000Z",
    });
    expect(detail.resources).toEqual([]);
    expect(detail.relatedEvents).toEqual([]);
  });
});

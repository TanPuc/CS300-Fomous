import { NextRequest } from "next/server";
import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./[id]/route";
import { POST } from "./upload/route";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  findEventById: vi.fn(),
  findMediaAssetById: vi.fn(),
  createMediaAsset: vi.fn(),
  findClubMembership: vi.fn(),
  getAuthContext: vi.fn(),
  assertCanManageEvent: vi.fn(),
}));
vi.mock("@/database", () => ({
  findEventById: mocks.findEventById,
  findMediaAssetById: mocks.findMediaAssetById,
  createMediaAsset: mocks.createMediaAsset,
  findClubMembership: mocks.findClubMembership,
}));
vi.mock("@/lib/current-user", () => ({ getAuthContext: mocks.getAuthContext }));
vi.mock("@/server/event/eventManagementService", () => ({
  EventManagementService: { assertCanManageEvent: mocks.assertCanManageEvent },
}));

const eventId = "11111111-1111-4111-8111-111111111111";
const mediaId = "22222222-2222-4222-8222-222222222222";
const origin = "https://fomous.example.test";
const pdf = "%PDF-1.7 test fixture";
const asset = {
  id: mediaId, eventId, uploadedBy: "uploader", originalFilename: "workshop notes.pdf",
  mimeType: "application/pdf", data: Buffer.from(pdf),
};
const organizer = { status: "active", role: "club_organizer", user: { id: "organizer", role: "club_organizer" } };

const upload = (body: FormData | string) =>
  POST(new NextRequest(`${origin}/api/media/upload`, { method: "POST", body }));
const read = (id = mediaId) =>
  GET(new NextRequest(`${origin}/api/media/${id}`), { params: Promise.resolve({ id }) });
const formFor = (purpose: string, file?: File, target?: string) => {
  const form = new FormData();
  form.set("purpose", purpose);
  if (target) form.set("eventId", target);
  if (file) form.set("file", file);
  return form;
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAuthContext.mockResolvedValue(organizer);
  mocks.findMediaAssetById.mockResolvedValue(asset);
  mocks.findEventById.mockResolvedValue({ id: eventId, clubId: "club-1", publicationStatus: "draft" });
  mocks.createMediaAsset.mockImplementation(async (input) => ({ id: mediaId, ...input }));
});

afterEach(() => vi.restoreAllMocks());

describe("media upload route", () => {
  it("normalizes an image to WebP and associates it with a managed event", async () => {
    const png = await sharp({ create: { width: 320, height: 100, channels: 3, background: "#143059" } }).png().toBuffer();
    const file = new File([new Uint8Array(png)], " Workshop cover.png", { type: "image/png" });
    const response = await upload(formFor("event_banner", file, eventId));
    expect(response.status).toBe(201);
    expect((await response.json()).data).toMatchObject({
      id: mediaId, url: `/api/media/${mediaId}`, mimeType: "image/webp", originalFilename: "Workshop-cover.webp",
      width: 320, height: 100,
    });
    expect(mocks.assertCanManageEvent).toHaveBeenCalledWith(organizer.user, expect.objectContaining({ id: eventId }));
    const saved = mocks.createMediaAsset.mock.calls[0][0];
    expect(saved).toMatchObject({ eventId, uploadedBy: organizer.user.id });
    expect((await sharp(saved.data).metadata()).format).toBe("webp");
  });

  it("keeps a staged PDF byte-for-byte", async () => {
    const file = new File([pdf], "Notes.pdf", { type: "application/pdf" });
    const response = await upload(formFor("event_slide", file));
    expect(response.status).toBe(201);
    expect((await response.json()).data).toMatchObject({ mimeType: "application/pdf", width: null, height: null });
    expect(mocks.createMediaAsset).toHaveBeenCalledWith(expect.objectContaining({ data: Buffer.from(pdf), eventId: null }));
  });

  it.each([
    ["not multipart", (): string => "invalid", "INVALID_FORM_DATA"],
    ["unknown purpose", () => formFor("other"), "INVALID_PURPOSE"],
    ["missing file", () => formFor("event_banner"), "MISSING_FILE"],
    ["invalid identifier", () => formFor("event_banner", undefined, "wrong-id"), "INVALID_EVENT_ID"],
    ["unsupported file type", () => formFor("event_banner", new File(["text"], "text.txt", { type: "text/plain" })), "INVALID_FILE"],
    ["malformed PNG", () => formFor("event_banner", new File(["broken"], "image.png", { type: "image/png" })), "INVALID_IMAGE"],
    ["malformed PDF", () => formFor("event_slide", new File(["broken"], "notes.pdf", { type: "application/pdf" })), "INVALID_PDF"],
  ] as const)("rejects %s without creating media", async (_label, body, code) => {
    const response = await upload(body());
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe(code);
    expect(mocks.createMediaAsset).not.toHaveBeenCalled();
  });

  it("reports a persistence failure and does not return an asset URL", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.createMediaAsset.mockRejectedValue(new Error("Storage unavailable"));
    const response = await upload(formFor("event_document", new File([pdf], "notes.pdf", { type: "application/pdf" })));
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: { code: "UPLOAD_FAILED" } });
  });
});

describe("media read route", () => {
  it.each(["published", "cancelled"])("serves media linked to a %s event with public cache headers", async (publicationStatus) => {
    mocks.findEventById.mockResolvedValue({ publicationStatus });
    const response = await read();
    expect(await response.text()).toBe(pdf);
    expect(response.headers.get("cache-control")).toBe("public, max-age=3600, immutable");
    expect(response.headers.get("content-disposition")).toBe('inline; filename="workshop-notes.pdf"');
    expect(mocks.getAuthContext).not.toHaveBeenCalled();
  });

  it("permits the owning organizer to view draft media with private cache headers", async () => {
    mocks.findClubMembership.mockResolvedValue({ clubId: "club-1", clubRole: "organizer" });
    const response = await read();
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.findClubMembership).toHaveBeenCalledWith("club-1", organizer.user.id);
  });

  it("requires a signed-in viewer with draft access", async () => {
    mocks.getAuthContext.mockResolvedValueOnce({ status: "guest", role: "guest" });
    expect((await read()).status).toBe(401);
    mocks.findClubMembership.mockResolvedValue(null);
    expect((await read()).status).toBe(403);
  });
});

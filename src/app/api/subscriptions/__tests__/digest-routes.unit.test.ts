import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DigestValidationError } from "@/server/notifications/digestService";
import { privateJsonError } from "@/server/http";
import { GET, PATCH } from "../digest/route";
import { GET as preview } from "../digest/preview/route";

vi.mock("server-only", () => ({}));
const mocks = vi.hoisted(() => ({
  authorize: vi.fn(), getPreferences: vi.fn(), updatePreferences: vi.fn(), preview: vi.fn(),
}));
vi.mock("@/server/authorization", () => ({ requireApiRole: mocks.authorize }));
vi.mock("@/server/notifications/digestService", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/notifications/digestService")>()),
  getUserDigestPreferences: mocks.getPreferences,
  updateUserDigestPreferences: mocks.updatePreferences,
  buildUserDigestPreview: mocks.preview,
}));

const request = (method: string, body?: string) => new NextRequest("https://example.test/api/subscriptions/digest", { method, body });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.authorize.mockResolvedValue({ context: { user: { id: "student-1" } } });
});
afterEach(() => vi.restoreAllMocks());

describe("digest preference and preview routes", () => {
  it("loads the signed-in user's preferences and saves a partial preference patch", async () => {
    mocks.getPreferences.mockResolvedValue({ frequency: "daily", drlOnly: true });
    mocks.updatePreferences.mockResolvedValue({ frequency: "weekly", drlOnly: true });
    const current = await GET(request("GET"));
    expect(current.headers.get("cache-control")).toBe("private, no-store");
    expect(await current.json()).toEqual({ data: { frequency: "daily", drlOnly: true } });
    const saved = await PATCH(request("PATCH", JSON.stringify({ frequency: "weekly" })));
    expect(mocks.updatePreferences).toHaveBeenCalledWith("student-1", { frequency: "weekly" });
    expect(await saved.json()).toEqual({ data: { frequency: "weekly", drlOnly: true }, message: "Digest preferences saved." });
  });

  it("returns the digest preview and keeps the message private", async () => {
    const result = { matchingEventCount: 1, subject: "Campus digest", text: "Workshop", html: "<p>Workshop</p>" };
    mocks.preview.mockResolvedValue(result);
    const response = await preview(request("GET"));
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ data: result });
    expect(mocks.preview).toHaveBeenCalledWith("student-1");
  });

  it("rejects malformed payloads and preserves preference validation errors", async () => {
    const malformed = await PATCH(request("PATCH", "not JSON"));
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toMatchObject({ error: { code: "INVALID_JSON" } });
    expect(mocks.updatePreferences).not.toHaveBeenCalled();
    mocks.updatePreferences.mockRejectedValue(new DigestValidationError("Choose daily, weekly, or off."));
    const rejected = await PATCH(request("PATCH", JSON.stringify({ frequency: "monthly" })));
    expect(rejected.status).toBe(400);
    expect(await rejected.json()).toMatchObject({
      error: { code: "VALIDATION_ERROR", message: "Choose daily, weekly, or off." },
    });
  });

  it("reports an unavailable preview without exposing internal errors", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.preview.mockRejectedValue(new Error("Internal query details"));
    const response = await preview(request("GET"));
    expect(response.status).toBe(500);
    expect(await response.json()).toMatchObject({ error: { message: "Unable to build email digest preview." } });
  });

  it("requires authentication for each preference and preview route", async () => {
    mocks.authorize.mockImplementation(async () => ({ response: privateJsonError(401, "UNAUTHORIZED", "Sign in required.") }));
    const responses = await Promise.all([GET(request("GET")), PATCH(request("PATCH", "{}")), preview(request("GET"))]);
    expect(responses.map((response) => response.status)).toEqual([401, 401, 401]);
    for (const service of [mocks.getPreferences, mocks.updatePreferences, mocks.preview]) expect(service).not.toHaveBeenCalled();
  });
});

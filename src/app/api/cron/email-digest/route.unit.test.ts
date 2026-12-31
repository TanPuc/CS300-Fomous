import { NextRequest } from "next/server";
import { beforeEach, expect, it, vi } from "vitest";
import { GET } from "./route";

const { runEmailDigest, closeDb } = vi.hoisted(() => ({ runEmailDigest: vi.fn(), closeDb: vi.fn() }));
vi.mock("@/server/db", () => ({ closeDb }));
vi.mock("@/server/notifications/digestService", () => ({ runEmailDigest }));

const request = (query: string) => new NextRequest(`http://localhost/api/cron/email-digest?${query}`);

beforeEach(() => vi.resetAllMocks());

it("runs a forced digest at the requested Vietnam calendar date and closes the connection", async () => {
  runEmailDigest.mockResolvedValue({ sent: 2 });
  const response = await GET(request("date=2026-12-30&force=true"));
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(await response.json()).toEqual({ data: { sent: 2 } });
  expect(runEmailDigest).toHaveBeenCalledWith({ now: new Date("2026-12-29T17:00:00Z"), force: true });
  expect(closeDb).toHaveBeenCalledOnce();
});

it.each(["30-12-2026", "2026-13-01"])("rejects invalid digest date %s before processing", async (date) => {
  const response = await GET(request(`date=${date}`));
  expect(response.status).toBe(400);
  expect(await response.json()).toMatchObject({ error: { code: "INVALID_DATE" } });
  expect(runEmailDigest).not.toHaveBeenCalled();
  expect(closeDb).not.toHaveBeenCalled();
});

it("returns the digest failure and closes the database even when delivery fails", async () => {
  runEmailDigest.mockRejectedValue(new Error("SMTP unavailable"));
  const response = await GET(request(""));
  expect(response.status).toBe(500);
  expect(await response.json()).toMatchObject({ error: { code: "DIGEST_FAILED", message: "SMTP unavailable" } });
  expect(runEmailDigest).toHaveBeenCalledWith({ now: undefined, force: false });
  expect(closeDb).toHaveBeenCalledOnce();
});

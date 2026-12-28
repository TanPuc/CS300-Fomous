import { afterEach, describe, expect, it, vi } from "vitest";
import {
  msUntilNextIctHour,
  startDigestScheduler,
} from "../../../../scripts/digest-scheduler.mjs";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("digestScheduler", () => {
  it("computes milliseconds until the next 07:00 ICT", () => {
    expect(msUntilNextIctHour(new Date("2026-12-27T23:30:00Z"))).toBe(30 * 60_000);
    expect(msUntilNextIctHour(new Date("2026-12-28T00:00:00Z"))).toBe(86_400_000);
    expect(msUntilNextIctHour(new Date("2026-12-28T17:30:00Z"))).toBe(6.5 * 3_600_000);
    expect(msUntilNextIctHour(new Date("2026-12-28T00:00:00+07:00"), 8)).toBe(8 * 3_600_000);
  });

  it("fires immediately with --run-now, then reschedules after each run", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ data: { digestDate: "2026-12-28", skipped: false } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const callbacks: Array<() => void | Promise<void>> = [];
    const delays: number[] = [];
    const logger = { log: vi.fn(), error: vi.fn() };
    const { initial, stop } = startDigestScheduler({
      runNow: true,
      hour: 7,
      baseUrl: "http://localhost:3000",
      schedule: (fn, delay) => {
        callbacks.push(fn);
        delays.push(delay);
        return callbacks.length;
      },
      cancel: vi.fn(),
      logger,
    });

    await initial;
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:3000/api/cron/email-digest",
      { cache: "no-store" },
    );
    expect(delays).toHaveLength(1);
    expect(delays[0]).toBeGreaterThan(0);
    expect(delays[0]).toBeLessThanOrEqual(86_400_000);

    await callbacks[0]();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(callbacks).toHaveLength(2);

    stop();
    expect(logger.log).toHaveBeenCalledWith("Digest scheduler stopped.");
  });

  it("keeps scheduling when a scheduled digest request fails", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => null })
      .mockResolvedValueOnce({ ok: true, status: 200, json: async () => ({ data: {} }) });
    vi.stubGlobal("fetch", fetchMock);

    const callbacks: Array<() => void | Promise<void>> = [];
    const logger = { log: vi.fn(), error: vi.fn() };
    const { stop } = startDigestScheduler({
      schedule: (fn) => {
        callbacks.push(fn);
        return callbacks.length;
      },
      cancel: vi.fn(),
      logger,
    });

    await callbacks[0]();
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(callbacks).toHaveLength(2);

    await callbacks[1]();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(logger.error).toHaveBeenCalledTimes(1);
    stop();
  });
});

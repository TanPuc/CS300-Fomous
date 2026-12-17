import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  decodeGoogleOAuthState,
  encodeGoogleOAuthState,
  sanitizeReturnTo,
} from "@/lib/google-oauth-state";

describe("google-oauth-state", () => {
  beforeEach(() => {
    process.env.AUTH0_SECRET = "test-secret";
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("encodes and decodes a valid state", () => {
    vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));
    const state = encodeGoogleOAuthState({
      eventId: "intro-to-git",
      returnTo: "/events/intro-to-git",
      uid: "user-123",
      ts: Date.now(),
    });

    const payload = decodeGoogleOAuthState(state);
    expect(payload).toMatchObject({
      eventId: "intro-to-git",
      returnTo: "/events/intro-to-git",
      uid: "user-123",
    });
  });

  it("rejects a tampered state", () => {
    vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));
    const state = encodeGoogleOAuthState({
      eventId: "intro-to-git",
      returnTo: "/events/intro-to-git",
      uid: "user-123",
      ts: Date.now(),
    });
    const tampered = state.slice(0, -2) + "aa";
    expect(() => decodeGoogleOAuthState(tampered)).toThrow("Invalid state signature");
  });

  it("rejects expired state", () => {
    vi.setSystemTime(new Date("2026-12-09T10:00:00Z"));
    const state = encodeGoogleOAuthState({
      eventId: "intro-to-git",
      returnTo: "/events/intro-to-git",
      uid: "user-123",
      ts: Date.now() - 16 * 60 * 1000,
    });
    expect(() => decodeGoogleOAuthState(state)).toThrow("State expired");
  });

  it("sanitizeReturnTo blocks unsafe redirects", () => {
    expect(sanitizeReturnTo("https://evil.com")).toBe("/");
    expect(sanitizeReturnTo("//evil.com")).toBe("/");
    expect(sanitizeReturnTo("")).toBe("/");
    expect(sanitizeReturnTo(null)).toBe("/");
    expect(sanitizeReturnTo("/events/intro-to-git")).toBe("/events/intro-to-git");
  });
});

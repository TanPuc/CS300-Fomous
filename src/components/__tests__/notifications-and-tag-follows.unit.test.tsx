// @vitest-environment jsdom

import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useTagSubscriptions } from "@/hooks/useTagSubscriptions";
import NotificationBell from "../shared/NotificationBell";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const notice = {
  id: "notice-1", title: "Upcoming club workshop", body: "Bring your laptop", href: "/events/robotics",
  type: "club_announcement", createdAt: "2026-12-28T00:00:00Z", readAt: null,
};
const announcements = () => Response.json({ data: [notice], meta: { unreadCount: 1 } });
const tag = { id: "workshop", slug: "workshop", name: "Workshop" };

beforeEach(() => {
  fetchApi.mockReset();
  vi.stubGlobal("fetch", fetchApi);
  window.history.replaceState(null, "", "/events");
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("NotificationBell", () => {
  it("retries a failed list request and marks a selected announcement read before navigating", async () => {
    fetchApi.mockResolvedValueOnce(announcements()).mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(announcements()).mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<NotificationBell />);
    fireEvent.click(await screen.findByRole("button", { name: "Notifications (1 unread)" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("Couldn’t load notifications"));
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    fireEvent.click(await screen.findByRole("button", { name: /Upcoming club workshop/ }));
    expect(router.push).toHaveBeenCalledWith("/events/robotics");
    expect(fetchApi).toHaveBeenLastCalledWith("/api/notifications/notice-1", { method: "PATCH" });
    expect(screen.queryByRole("region", { name: "Notifications" })).toBeNull();
    expect(screen.getByRole("button", { name: "Notifications" })).toBeTruthy();
  });

  it("keeps unread items on a bulk update failure and restores focus after retry", async () => {
    fetchApi.mockResolvedValueOnce(announcements()).mockResolvedValueOnce(announcements())
      .mockResolvedValueOnce(new Response(null, { status: 503 })).mockResolvedValueOnce(new Response(null, { status: 204 }));
    render(<NotificationBell />);
    const trigger = await screen.findByRole("button", { name: "Notifications (1 unread)" });
    fireEvent.click(trigger);
    fireEvent.click(await screen.findByRole("button", { name: "Mark all read" }));
    expect(await screen.findByText("Couldn’t mark notifications as read. Try again.")).toBeTruthy();
    expect(trigger.getAttribute("aria-label")).toBe("Notifications (1 unread)");
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    await waitFor(() => expect(trigger.getAttribute("aria-label")).toBe("Notifications"));
    expect(document.activeElement).toBe(trigger);
    fireEvent.keyDown(trigger, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Notifications" })).toBeNull();
  });
});

describe("useTagSubscriptions", () => {
  it("keeps a local mutation when a stale server response arrives and rolls back rejected changes", async () => {
    let resolveState!: (response: Response) => void;
    fetchApi.mockReturnValueOnce(new Promise((resolve) => { resolveState = resolve; }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { tagId: tag.id } }));
    fetchApi.mockResolvedValueOnce(Response.json({ error: { message: "Unfollow was rejected" } }, { status: 409 }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { tagId: tag.id, unfollowed: true } }));
    const { result } = renderHook(() => useTagSubscriptions([], true));
    await act(() => result.current.toggleTagFollow(tag));
    expect(result.current.followedTagIds.has(tag.id)).toBe(true);
    await act(() => resolveState(Response.json({ data: { tags: [] } })));
    expect(result.current.followedTagIds.has(tag.id)).toBe(true);
    await act(() => result.current.toggleTagFollow(tag));
    expect(result.current.toast).toMatchObject({ tone: "error", message: "Unfollow was rejected" });
    expect(result.current.followedTagIds.has(tag.id)).toBe(true);
    await act(() => result.current.toggleTagFollow(tag));
    expect(result.current.toast).toMatchObject({ tone: "success", message: "Unfollowed Workshop tag." });
    expect(result.current.followedTagIds.has(tag.id)).toBe(false);
    expect(result.current.pendingTagIds.size).toBe(0);
    act(() => result.current.dismissToast());
    expect(result.current.toast).toBeNull();
  });

  it("processes a post-login intent once and preserves unrelated search parameters", async () => {
    window.history.replaceState(null, "", "/events?view=calendar&pendingTag=workshop");
    fetchApi.mockResolvedValueOnce(Response.json({ data: { tags: [] } }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { tagId: tag.id } }));
    const { result, rerender } = renderHook(() => useTagSubscriptions([], true));
    await waitFor(() => expect(result.current.followedTagIds.has(tag.id)).toBe(true));
    expect(window.location.search).toBe("?view=calendar");
    expect(result.current.toast).toMatchObject({ tone: "success", message: "Tag followed for event updates." });
    rerender();
    expect(fetchApi).toHaveBeenCalledTimes(2);
  });
});

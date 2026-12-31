// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClubDirectoryItemDto, TagDirectoryItemDto } from "@/types/subscription";
import SubscriptionsView from "../subscriptions/SubscriptionsView";
import "../../../tests/unit/dialog";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("../shared/TopNavbar", () => ({ default: () => null }));
vi.mock("../shared/SiteFooter", () => ({ default: () => null }));

const robotics: ClubDirectoryItemDto = {
  id: "club-1", name: "Robotics Club", slug: "robotics", category: "Academic",
  description: "Robots and electronics", logoUrl: null, websiteUrl: null, socialUrl: null,
  contactEmail: null, verifiedAt: null, subscriberCount: 4, memberCount: 2,
  upcomingEventCount: 1, totalEventCount: 2, isSubscribed: false, notifyEmail: true,
};
const music = { ...robotics, id: "club-2", name: "Music Club", category: "Arts", description: "Campus band" };
const workshop: TagDirectoryItemDto = {
  id: "tag-1", name: "Workshop", slug: "workshop", description: "Hands-on events", color: "blue",
  eventCount: 2, followerCount: 3, isFollowed: false, notifyEmail: true,
};
const props = { role: "student" as const, isAuthenticated: true, initialClubs: [robotics], initialTags: [workshop], initialCategories: ["Academic", "Arts"] };
const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const emptySubscriptions = () => Response.json({ data: { clubs: [], tags: [] } });
const error = (message: string) => Response.json({ error: { message } }, { status: 400 });
const button = (name: string) => screen.getByRole("button", { name });
const toggle = (name: string) => screen.getByRole("switch", { name });

beforeEach(() => {
  window.history.replaceState({}, "", "/subscriptions");
  fetchApi.mockReset();
  vi.stubGlobal("fetch", fetchApi);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("SubscriptionsView", () => {
  it("filters the directory by category and search, then clears the empty filter", () => {
    render(<SubscriptionsView {...props} role="guest" isAuthenticated={false} initialClubs={[robotics, music]} />);
    fireEvent.change(screen.getByLabelText("Filter clubs by category"), { target: { value: "Arts" } });
    expect(screen.queryByRole("link", { name: "Robotics Club profile" })).toBeNull();
    expect(screen.getByRole("link", { name: "Music Club profile" })).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Search clubs by name or description"), { target: { value: "no match" } });
    expect(screen.getByRole("heading", { name: "No matching clubs found" })).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: /Clear filters/i })[0]);
    expect(screen.getByRole("link", { name: "Robotics Club profile" })).toBeTruthy();
    expect(fetchApi).not.toHaveBeenCalled();
  });

  it("follows a club, rolls back a rejected email toggle, and retries an unfollow", async () => {
    fetchApi.mockResolvedValueOnce(emptySubscriptions());
    fetchApi.mockResolvedValueOnce(Response.json({ data: { clubId: robotics.id, notifyEmail: true }, meta: { subscriberCount: 5 } }));
    fetchApi.mockResolvedValueOnce(error("Preferences could not be changed"));
    fetchApi.mockResolvedValueOnce(error("Unfollow failed"));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { unsubscribed: true }, meta: { subscriberCount: 4 } }));
    render(<SubscriptionsView {...props} />);
    fireEvent.click(button("Follow"));
    expect(await screen.findByText("Following Robotics Club.")).toBeTruthy();
    expect(fetchApi).toHaveBeenNthCalledWith(2, "/api/subscriptions/clubs", expect.objectContaining({
      method: "POST", body: JSON.stringify({ clubId: robotics.id, notifyEmail: true }),
    }));
    fireEvent.click(toggle("Email alerts for Robotics Club"));
    expect(await screen.findByText("Preferences could not be changed")).toBeTruthy();
    expect(toggle("Email alerts for Robotics Club").getAttribute("aria-checked")).toBe("true");

    fireEvent.click(button("Following"));
    const dialog = screen.getByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Unfollow" }));
    expect(await within(dialog).findByText("Unfollow failed")).toBeTruthy();
    fireEvent.click(within(dialog).getByRole("button", { name: "Unfollow" }));
    expect(await screen.findByText("Unfollowed Robotics Club.")).toBeTruthy();
    expect(fetchApi).toHaveBeenLastCalledWith(`/api/subscriptions/clubs/${robotics.id}`, { method: "DELETE" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("rolls back a failed tag follow, changes alerts independently, and unfollows the tag", async () => {
    fetchApi.mockResolvedValueOnce(emptySubscriptions());
    fetchApi.mockResolvedValueOnce(error("Tag follow failed"));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { tagId: workshop.id, notifyEmail: true }, meta: { followerCount: 4 } }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { tagId: workshop.id, notifyEmail: false } }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { unfollowed: true }, meta: { followerCount: 3 } }));
    render(<SubscriptionsView {...props} initialTab="tags" />);
    fireEvent.click(toggle("Follow Workshop tag"));
    expect(await screen.findByText("Tag follow failed")).toBeTruthy();
    expect(toggle("Follow Workshop tag").getAttribute("aria-checked")).toBe("false");
    fireEvent.click(toggle("Follow Workshop tag"));
    expect(await screen.findByText("Following Workshop tag.")).toBeTruthy();
    fireEvent.click(toggle("Email alerts for Workshop tag"));
    expect(await screen.findByText("Email alerts paused for Workshop.")).toBeTruthy();
    fireEvent.click(toggle("Unfollow Workshop tag"));
    expect(await screen.findByText("Unfollowed Workshop tag.")).toBeTruthy();
    expect(screen.queryByRole("switch", { name: "Email alerts for Workshop tag" })).toBeNull();
  });

  it("consumes a post-login club and tag intent once and removes both query parameters", async () => {
    window.history.replaceState({}, "", "/subscriptions?tab=tags&pendingClub=club-1&pendingTag=tag-1");
    fetchApi.mockImplementation(async (url) => {
      if (url === "/api/subscriptions/clubs") return Response.json({ data: { clubId: robotics.id, notifyEmail: true }, meta: { subscriberCount: 5 } });
      if (url === "/api/subscriptions/tags") return Response.json({ data: { tagId: workshop.id, notifyEmail: true }, meta: { followerCount: 4 } });
      return emptySubscriptions();
    });
    const view = render(<SubscriptionsView {...props} initialTab="tags" />);
    await waitFor(() => expect(toggle("Unfollow Workshop tag").getAttribute("aria-checked")).toBe("true"));
    expect(window.location.search).toBe("?tab=tags");
    view.rerender(<SubscriptionsView {...props} initialTab="tags" />);
    expect(fetchApi.mock.calls.filter(([, options]) => options?.method === "POST")).toHaveLength(2);
  });

  it("saves weekly digest preferences and retries an unavailable preview", async () => {
    fetchApi.mockResolvedValueOnce(emptySubscriptions());
    fetchApi.mockResolvedValueOnce(Response.json({ data: { frequency: "weekly", drlOnly: true } }));
    fetchApi.mockResolvedValueOnce(error("Preview temporarily unavailable"));
    fetchApi.mockResolvedValueOnce(Response.json({ data: {
      preferences: { frequency: "weekly", drlOnly: true }, subject: "Upcoming workshops", text: "Meet at Lab A",
      events: [{ id: "event-1", title: "Robotics workshop", clubName: robotics.name, locationSummary: "Lab A", hasDrl: true, tagNames: [workshop.name] }],
    } }));
    render(<SubscriptionsView {...props} />);
    fireEvent.change(screen.getByLabelText("Frequency"), { target: { value: "weekly" } });
    fireEvent.click(toggle("Notify for DRL events only"));
    fireEvent.click(button("Save settings"));
    expect(await screen.findByText("Digest preferences saved.")).toBeTruthy();
    expect(fetchApi).toHaveBeenNthCalledWith(2, "/api/subscriptions/digest", expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ frequency: "weekly", drlOnly: true }),
    }));
    fireEvent.click(button("View full template"));
    expect(await screen.findByText("Preview temporarily unavailable")).toBeTruthy();
    fireEvent.click(button("Close"));
    fireEvent.click(button("View full template"));
    expect(await within(screen.getByRole("dialog")).findByText("Robotics workshop")).toBeTruthy();
    expect(screen.getByText(/Weekly \(Mondays at 07:00 GMT\+7\)/)).toBeTruthy();
    expect(screen.getByText("Meet at Lab A")).toBeTruthy();
  });

  it("preserves an unsaved Off setting after request failure and previews an empty digest after retry", async () => {
    fetchApi.mockResolvedValueOnce(emptySubscriptions());
    fetchApi.mockRejectedValueOnce(new Error("Connection unavailable"));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { frequency: "off", drlOnly: false } }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: {
      preferences: { frequency: "off", drlOnly: false }, matchingEventCount: 0, events: [],
      subject: "No new campus events", text: "Check back for upcoming activities.",
    } }));
    render(<SubscriptionsView {...props} />);
    const frequency = screen.getByLabelText("Frequency") as HTMLSelectElement;
    fireEvent.change(frequency, { target: { value: "off" } });
    fireEvent.click(button("Save settings"));
    expect(await screen.findByText("Unable to save digest settings.")).toBeTruthy();
    expect(frequency.value).toBe("off");
    fireEvent.click(button("Save settings"));
    expect(await screen.findByText("Digest preferences saved.")).toBeTruthy();
    fireEvent.click(button("View full template"));
    const preview = within(screen.getByRole("dialog"));
    expect(await preview.findByText("No new campus events")).toBeTruthy();
    expect(preview.getByText("Check back for upcoming activities.")).toBeTruthy();
  });
});

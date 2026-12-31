// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ClubProfilePageData } from "@/types/subscription";
import { club, draft } from "../../../tests/unit/event-fixtures";
import ClubProfileView from "../clubs/ClubProfileView";
import "../../../tests/unit/dialog";

vi.mock("../shared/TopNavbar", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/clubs/robotics",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const profile: ClubProfilePageData = {
  club: {
    ...club, category: "Technology", description: null, verifiedAt: null,
    socialUrl: "https://facebook.com/example", websiteUrl: "https://robotics.example.test",
    contactEmail: "robotics@example.test", subscriberCount: 0, memberCount: 8,
    upcomingEventCount: 0, happeningNowEventCount: 1, pastEventCount: 0, totalEventCount: 1,
    isSubscribed: false, notifyEmail: true,
  },
  upcomingEvents: [],
  happeningNowEvents: [{ ...draft, publicationStatus: "published", lifecycle: "happening_now" }],
  pastEvents: [],
};
const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const mutations = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const failure = (message: string) => Response.json({ error: { message } }, { status: 503 });
const subscription = () => Response.json({ data: { clubId: club.id, notifyEmail: true }, meta: { subscriberCount: 1 } });
const button = (name: string) => screen.getByRole("button", { name });
const alerts = () => screen.getByRole("switch", { name: "Email alerts for Robotics Club" });

function openProfile(data = profile) {
  return render(<ClubProfileView profile={data} role="student" isAuthenticated
    hasGoogleCalendarLinked={false} initialRegisteredEventIds={[]} initialFollowedTagIds={[]} />);
}

beforeEach(() => {
  window.history.replaceState(null, "", "/clubs/robotics");
  mutations.mockReset();
  fetchApi.mockReset().mockImplementation(async (url, options) => url === "/api/subscriptions"
    ? Response.json({ data: { tags: [], clubs: [] } })
    : mutations(url, options));
  vi.stubGlobal("fetch", fetchApi);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("ClubProfileView", () => {
  it("opens the current event list by default and switches to upcoming and past empty states", () => {
    openProfile();
    expect(screen.getByRole("link", { name: /Robotics workshop/i })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Facebook" }).getAttribute("href")).toBe(profile.club.socialUrl);
    expect(screen.getByRole("link", { name: "Email" }).getAttribute("href")).toBe("mailto:robotics@example.test");
    fireEvent.click(button("Upcoming events"));
    expect(screen.getByText("No upcoming events scheduled")).toBeTruthy();
    fireEvent.click(button("Past events"));
    expect(screen.getByText("No past events recorded")).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Robotics workshop/i })).toBeNull();
  });

  it("follows after retrying and rolls back email preferences on update failure", async () => {
    mutations.mockResolvedValueOnce(failure("Follow unavailable")).mockResolvedValueOnce(subscription());
    mutations.mockResolvedValueOnce(failure("Preference unavailable")).mockResolvedValueOnce(subscription());
    openProfile();
    fireEvent.click(button("Follow"));
    expect(await screen.findByText("Follow unavailable")).toBeTruthy();
    fireEvent.click(button("Follow"));
    expect(await screen.findByText("Following Robotics Club.")).toBeTruthy();
    expect(alerts().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(alerts());
    expect(alerts().getAttribute("aria-checked")).toBe("false");
    expect(await screen.findByText("Preference unavailable")).toBeTruthy();
    expect(alerts().getAttribute("aria-checked")).toBe("true");
    fireEvent.click(alerts());
    expect(await screen.findByText("Email alerts paused for Robotics Club.")).toBeTruthy();
    expect(mutations).toHaveBeenLastCalledWith("/api/subscriptions/clubs/club-1", expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ notifyEmail: false }),
    }));
  });

  it("completes a pending follow after sign-in and requires confirmation to remove it", async () => {
    window.history.replaceState(null, "", "/clubs/robotics?pendingClub=club-1&ref=directory");
    mutations.mockResolvedValueOnce(subscription())
      .mockResolvedValueOnce(failure("Unfollow unavailable"))
      .mockResolvedValueOnce(Response.json({ data: { unsubscribed: true }, meta: { subscriberCount: 0 } }));
    openProfile();
    fireEvent.click(await screen.findByRole("button", { name: "Following" }));
    expect(window.location.search).toBe("?ref=directory");
    expect(mutations).toHaveBeenCalledOnce();
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Unfollow" }));
    expect(await dialog.findByText("Unfollow unavailable")).toBeTruthy();
    fireEvent.click(dialog.getByRole("button", { name: "Unfollow" }));
    expect(await screen.findByText("Unfollowed Robotics Club.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
    expect(button("Follow")).toBeTruthy();
  });
});

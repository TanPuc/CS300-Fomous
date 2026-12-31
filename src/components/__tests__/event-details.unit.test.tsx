// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventDetailDto, EventResourceDto } from "@/lib/events/types";
import { club, draft } from "../../../tests/unit/event-fixtures";
import EventDetails from "../events/EventDetails";
import EventResourceCard from "../events/EventResourceCard";
import "../../../tests/unit/dialog";

vi.mock("../shared/TopNavbar", () => ({ default: () => null }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/events/robotics-workshop",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const event: EventDetailDto = {
  ...draft, publicationStatus: "published", bannerUrl: "/api/media/banner",
  club: { ...club, description: "Student robotics club", websiteUrl: null, contactEmail: null },
  relatedEvents: [],
};
const photo: EventResourceDto = {
  id: "photo", resourceType: "photos", title: "Robotics team",
  url: "https://example.test/team.png?size=large", description: "The student team", sortOrder: 0,
};
const video: EventResourceDto = {
  ...photo, id: "video", resourceType: "video", title: "Robot demonstration",
  url: "https://example.test/robot.mp4",
};
const button = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  window.history.replaceState(null, "", "/events/robotics-workshop");
  fetchApi.mockReset().mockImplementation(async () => Response.json({ data: { tags: [], clubs: [] } }));
  vi.stubGlobal("fetch", fetchApi);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("EventDetails", () => {
  it("expands the banner and shows the meeting, external registration and conflicting event links", () => {
    render(<EventDetails event={{
      ...event, format: "Online", meetingUrl: "https://example.test/workshop",
      registrationUrl: "https://example.test/signup", hasDrl: true, drlCategory: "3.1", drlPoints: 4,
      relatedEvents: [{ ...event, id: "related", slug: "campus-fair", title: "Campus fair", bannerUrl: null }],
    }} conflictingRegisteredEvents={[{ ...event, id: "overlap", slug: "robotics-club-meeting", title: "Club meeting" }]} />);
    fireEvent.click(button(/expand event banner/i));
    expect(button(/collapse event banner/i).getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByRole("link", { name: /Join meeting link/ }).getAttribute("href")).toBe("https://example.test/workshop");
    expect(screen.getByRole("link", { name: /External registration form/ }).getAttribute("href")).toBe("https://example.test/signup");
    expect(screen.getByRole("link", { name: /Club meeting/ }).getAttribute("href")).toBe("/events/robotics-club-meeting");
    expect(screen.getByRole("link", { name: /Campus fair/ })).toBeTruthy();
  });

  it.each([
    { label: "Event cancelled", changes: { publicationStatus: "cancelled" } },
    { label: "Event ended", changes: { lifecycle: "archived" } },
    { label: "Registration closed", changes: { registrationDeadline: draft.createdAt } },
  ] as const)("disables registration with the label '$label'", ({ label, changes }) => {
    render(<EventDetails event={{ ...event, ...changes }} />);
    expect((button(label) as HTMLButtonElement).disabled).toBe(true);
  });

  it("follows the event's host club and leaves it followed until unfollow is confirmed", async () => {
    fetchApi.mockImplementation(async (_url, options) => {
      if (options?.method === "POST") return Response.json({ data: { clubId: club.id }, meta: {} });
      if (options?.method === "DELETE") return Response.json({ data: { unsubscribed: true }, meta: {} });
      return Response.json({ data: { tags: [], clubs: [] } });
    });
    render(<EventDetails event={event} isAuthenticated role="student" />);
    fireEvent.click(button("Follow"));
    fireEvent.click(await screen.findByRole("button", { name: "Following" }));
    expect(fetchApi.mock.calls.some(([, options]) => options?.method === "DELETE")).toBe(false);
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Unfollow" }));
    expect(await screen.findByText("Unfollowed Robotics Club.")).toBeTruthy();
    expect(fetchApi).toHaveBeenLastCalledWith("/api/subscriptions/clubs/club-1", { method: "DELETE" });
  });
});

describe("EventResourceCard", () => {
  it("retries a gallery thumbnail without discarding its existing query string", () => {
    render(<EventResourceCard resources={[photo]} />);
    fireEvent.error(screen.getByRole("img", { name: photo.title }));
    fireEvent.click(button("Retry loading Robotics team"));
    expect(screen.getByRole("img", { name: photo.title }).getAttribute("src")).toBe(`${photo.url}&retry=1`);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("wraps gallery navigation between images and video by keyboard and button", () => {
    render(<EventResourceCard resources={[photo, video]} />);
    fireEvent.click(button("Open gallery"));
    const gallery = screen.getByRole("dialog", { name: "Event gallery" });
    expect(within(gallery).getByText("1 of 2")).toBeTruthy();
    fireEvent.keyDown(gallery, { key: "ArrowLeft" });
    expect(within(gallery).getByText("2 of 2")).toBeTruthy();
    expect(gallery.querySelector("video")?.getAttribute("src")).toBe(video.url);
    fireEvent.click(within(gallery).getByRole("button", { name: "Next" }));
    expect(within(gallery).getByRole("img", { name: photo.title })).toBeTruthy();
    fireEvent.click(within(gallery).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("groups recap, slides and supplemental links with their descriptions", () => {
    const resources: EventResourceDto[] = [
      { ...photo, id: "recap", resourceType: "recap", title: "Workshop recap", url: "https://example.test/recap" },
      { ...photo, id: "slides", resourceType: "slides", title: "Teaching slides", url: "https://example.test/slides.pdf" },
      { ...photo, id: "link", resourceType: "link", title: "Reading list", url: "https://example.test/reading" },
    ];
    render(<EventResourceCard resources={resources} />);
    for (const resource of resources) {
      const group = screen.getByText(resource.title).closest("li")!;
      expect(within(group).getByRole("link").getAttribute("href")).toBe(resource.url);
    }
  });
});

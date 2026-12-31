// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventResourceDto } from "@/lib/events/types";
import OrganizerEventManageView from "../organizer/OrganizerEventManageView";
import { club, draft, tag } from "../../../tests/unit/event-fixtures";
import "../../../tests/unit/dialog";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const props = { clubs: [club], tags: [tag], initialEvent: draft };
const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const button = (name: string) => screen.getByRole("button", { name });
const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const change = (id: string, value: string) => fireEvent.change(input(id), { target: { value } });
const base = `/api/organizer/events/${draft.id}`;
const mediaUrl = "/api/media/caa00000-0000-0000-0000-000000000001";
const resource: EventResourceDto = { id: "slides-1", title: "Campus slides", resourceType: "slides", url: "https://example.test/slides", description: null, sortOrder: 0 };
const response = (data: object) => Response.json({ data });
const error = (message: string) => Response.json({ error: { message } }, { status: 409 });

beforeEach(() => {
  fetchApi.mockReset().mockImplementation(async () => response([]));
  router.push.mockReset();
  router.refresh.mockReset();
  vi.stubGlobal("fetch", fetchApi);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("OrganizerEventManageView", () => {
  it("uploads a slide, saves its metadata, validates an edit and removes the saved resource", async () => {
    const updated = { ...resource, title: "Revised slides", url: "https://example.test/revised" };
    fetchApi.mockImplementation(async (url, options) => {
      if (url === "/api/media/upload") return response({ url: mediaUrl });
      if (options?.method === "POST") return response({ ...resource, url: mediaUrl });
      if (options?.method === "PATCH") return response(updated);
      if (options?.method === "DELETE") return response({ ok: true });
      return response([]);
    });
    const view = render(<OrganizerEventManageView {...props} />);
    const fileInput = view.container.querySelector('input[type="file"]')!;
    fireEvent.change(fileInput, { target: { files: [new File(["test"], "not-a-pdf.png", { type: "image/png" })] } });
    expect(screen.getByText("Unsupported document format. Choose a PDF file.")).toBeTruthy();
    fireEvent.change(fileInput, { target: { files: [new File(["%PDF-1.7"], "Campus slides.pdf", { type: "application/pdf" })] } });
    await waitFor(() => expect(input("res-title").value).toBe(resource.title));
    expect(input("res-url").value).toBe(mediaUrl);
    const upload = fetchApi.mock.calls.find(([url]) => url === "/api/media/upload")?.[1]?.body as FormData;
    expect(upload.get("eventId")).toBe(draft.id);
    expect(upload.get("purpose")).toBe("event_slide");
    fireEvent.click(button("Save resource"));
    fireEvent.click(await screen.findByRole("button", { name: "Edit Campus slides" }));
    change("edit-res-title", updated.title);
    change("edit-res-url", "http://example.test/revised");
    fireEvent.click(button("Save resource changes"));
    expect(screen.getByText("Enter a valid https:// URL or upload a file.")).toBeTruthy();
    change("edit-res-url", updated.url);
    fireEvent.click(button("Save resource changes"));
    expect(await screen.findByText("Resource updated.")).toBeTruthy();
    expect(screen.getByRole("link", { name: updated.url })).toBeTruthy();
    fireEvent.click(button("Remove"));
    expect(await screen.findByText("Resource removed.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: updated.url })).toBeNull();
    expect(fetchApi).toHaveBeenCalledWith(`${base}/resources/${resource.id}`, { method: "DELETE" });
  });

  it("renders filtered registrants and applies the same search to CSV export", async () => {
    fetchApi.mockImplementation(async () => Response.json({ data: [{
      registrationId: "registration-1", userId: "student-1", fullName: "Alex Student", email: "alex@example.test",
      studentId: "1234567", faculty: "Computing", registeredAt: draft.createdAt, calendarSyncStatus: "synced",
    }], meta: { total: 11, totalPages: 2 } }));
    render(<OrganizerEventManageView {...props} />);
    expect((await screen.findAllByText("Alex Student")).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByLabelText("Search registrants"), { target: { value: " alex@example.test " } });
    await waitFor(() => expect(fetchApi).toHaveBeenCalledWith(`${base}/registrants?search=alex%40example.test&page=1&limit=10`, { cache: "no-store" }));
    expect(screen.getByRole("link", { name: /CSV/i }).getAttribute("href")).toBe(`${base}/registrants?format=csv&search=alex%40example.test`);
    fireEvent.click(button("Next ›"));
    await waitFor(() => expect(fetchApi).toHaveBeenCalledWith(`${base}/registrants?search=alex%40example.test&page=2&limit=10`, { cache: "no-store" }));
  });

  it("can publish after a server validation failure and then cancel the published event", async () => {
    const published = { ...draft, publicationStatus: "published", canHardDelete: false };
    let attempts = 0;
    fetchApi.mockImplementation(async (url) => {
      if (url.endsWith("/publish")) return attempts++ === 0 ? error("An event detail is incomplete") : response(published);
      if (url.endsWith("/cancel")) return response({ ...published, publicationStatus: "cancelled" });
      return response([]);
    });
    render(<OrganizerEventManageView {...props} />);
    fireEvent.click(button("Publish"));
    fireEvent.click(button("Confirm & publish"));
    expect(await screen.findByText("An event detail is incomplete")).toBeTruthy();
    fireEvent.click(button("Publish"));
    fireEvent.click(button("Confirm & publish"));
    expect(await screen.findByText("Event published to the student feed.")).toBeTruthy();
    fireEvent.click(button("Cancel event"));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel event" }));
    expect(await screen.findByText("Event cancelled and synced calendars updated.")).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("preserves resource details across an edit failure and retains the row when removal is rejected", async () => {
    let editAttempts = 0;
    fetchApi.mockImplementation(async (_url, options) => {
      if (options?.method === "PATCH") {
        if (editAttempts++ === 0) throw new Error("Connection reset");
        return response({ ...resource, title: "Updated reference", description: "Lecture notes" });
      }
      if (options?.method === "DELETE") return error("Resource is temporarily locked");
      return response([]);
    });
    render(<OrganizerEventManageView {...props} initialEvent={{ ...draft, resources: [resource] }} />);
    fireEvent.click(button("Edit Campus slides"));
    change("edit-res-title", "Updated reference");
    change("edit-res-desc", "Lecture notes");
    fireEvent.click(button("Save resource changes"));
    expect(await screen.findByText("Network error while updating resource.")).toBeTruthy();
    expect(input("edit-res-title").value).toBe("Updated reference");
    fireEvent.click(button("Save resource changes"));
    expect(await screen.findByText("Resource updated.")).toBeTruthy();
    fireEvent.click(button("Remove"));
    expect(await screen.findByText("Resource is temporarily locked")).toBeTruthy();
    expect(screen.getByText("Updated reference")).toBeTruthy();
  });

  it("returns to the organizer directory only after the draft deletion succeeds", async () => {
    let attempts = 0;
    fetchApi.mockImplementation(async (_url, options) => options?.method === "DELETE"
      ? attempts++ === 0 ? error("Event changed before deletion") : response({ deleted: true })
      : response([]));
    render(<OrganizerEventManageView {...props} />);
    fireEvent.click(button("Delete"));
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "Delete event" }));
    expect(await dialog.findByText("Event changed before deletion")).toBeTruthy();
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(dialog.getByRole("button", { name: "Delete event" }));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/organizer?notice=Event%20deleted."));
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

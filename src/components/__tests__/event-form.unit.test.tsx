// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import EventFormWorkspace from "../organizer/EventFormWorkspace";
import { club, draft, tag } from "../../../tests/unit/event-fixtures";
import "../../../tests/unit/dialog";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const props = { clubs: [club], tags: [tag], backHref: "/organizer" };
const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const input = (id: string) => document.getElementById(id) as HTMLInputElement;
const change = (id: string, value: string) => fireEvent.change(input(id), { target: { value } });

beforeEach(() => {
  fetchApi.mockReset();
  vi.clearAllMocks();
  vi.stubGlobal("fetch", fetchApi);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("EventFormWorkspace", () => {
  it("stages valid resources and includes them in a private draft", async () => {
    const saved = vi.fn();
    fetchApi.mockResolvedValue(Response.json({ data: draft }));
    render(<EventFormWorkspace {...props} mode="create" onSaved={saved} />);
    change("event-title", draft.title);
    change("event-description", "Hands-on session");
    change("staged-res-title", "Slides");
    change("staged-res-url", "http://example.test/slides.pdf");
    fireEvent.click(button("Add resource"));
    expect(screen.getByText("Enter a valid https:// URL or upload a file.")).toBeTruthy();
    change("staged-res-url", "https://example.test/slides.pdf");
    fireEvent.click(button("Add resource"));
    expect(screen.getByText("https://example.test/slides.pdf")).toBeTruthy();
    fireEvent.click(button("Save as draft"));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(draft, "Draft saved.", undefined));
    const [url, request] = fetchApi.mock.lastCall!;
    expect(url).toBe("/api/organizer/events");
    expect(request?.method).toBe("POST");
    expect(JSON.parse(String(request?.body))).toMatchObject({
      mode: "draft", clubId: club.id, description: "Hands-on session",
      resources: [{ resourceType: "slides", title: "Slides", url: "https://example.test/slides.pdf" }],
    });
  });

  it("keeps edits when a discard dialog is dismissed and leaves only after confirmation", async () => {
    const user = userEvent.setup();
    render(<EventFormWorkspace {...props} mode="create" />);
    change("event-title", "Unsaved workshop");
    fireEvent.click(button("Cancel"));
    expect(screen.getByRole("heading", { name: "Discard unsaved changes?" })).toBeTruthy();
    await user.keyboard("{Escape}");
    expect(input("event-title").value).toBe("Unsaved workshop");
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(button("Cancel"));
    fireEvent.click(button("Discard changes"));
    expect(router.push).toHaveBeenCalledWith("/organizer");
  });

  it("guards page reload and internal navigation while the form has unsaved edits", () => {
    const onCancelEdit = vi.fn();
    render(<><a href="/subscriptions">Subscriptions</a><EventFormWorkspace {...props} mode="create" onCancelEdit={onCancelEdit} /></>);
    expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(true);
    change("event-title", "Unsaved workshop");
    expect(window.dispatchEvent(new Event("beforeunload", { cancelable: true }))).toBe(false);
    fireEvent.click(screen.getByRole("link", { name: "Subscriptions" }));
    expect(screen.getByRole("heading", { name: "Discard unsaved changes?" })).toBeTruthy();
    fireEvent.click(button("Discard changes"));
    expect(router.push).toHaveBeenCalledWith("/subscriptions");
    expect(onCancelEdit).not.toHaveBeenCalled();
  });

  it("keeps the banner drop zone available after an interrupted upload", async () => {
    fetchApi.mockRejectedValueOnce(new Error("Connection lost"));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { url: "/api/media/retried-banner" } }));
    render(<EventFormWorkspace {...props} mode="edit" initialEvent={draft} />);
    const zone = button(/Upload banner/i);
    const file = new File(["fixture"], "cover.png", { type: "image/png" });
    const dataTransfer = { files: [file] };
    fireEvent.dragOver(zone, { dataTransfer });
    fireEvent.dragLeave(zone, { dataTransfer });
    fireEvent.drop(zone, { dataTransfer });
    expect(await screen.findByText("Network error while uploading banner.")).toBeTruthy();
    fireEvent.drop(button(/Upload banner/i), { dataTransfer });
    expect(await screen.findByText(/Banner attached/)).toBeTruthy();
    const request = fetchApi.mock.lastCall?.[1]?.body as FormData;
    expect(request.get("eventId")).toBe(draft.id);
    expect(request.get("file")).toBe(file);
  });

  it("reloads a newer draft, reapplies the edited title, and saves against the new version", async () => {
    const saved = vi.fn();
    const latest = { ...draft, title: "Team version", updatedAt: "2026-12-02T00:00:00Z" };
    fetchApi.mockResolvedValueOnce(Response.json({
      error: { message: "Another organizer edited the draft" },
      conflict: { latestEvent: latest, updatedByName: "Organizer" },
    }, { status: 409 }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { ...latest, title: "My revision" } }));
    render(<EventFormWorkspace {...props} mode="edit" initialEvent={draft} onSaved={saved} />);
    change("event-title", "My revision");
    fireEvent.click(button("Save as draft"));
    fireEvent.click(await screen.findByRole("button", { name: "Reload latest version" }));
    expect(input("event-title").value).toBe("Team version");
    expect(screen.getByText("Yours: My revision")).toBeTruthy();
    fireEvent.click(button("Apply mine"));
    fireEvent.click(button("Save as draft"));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchApi.mock.lastCall?.[1]?.body))).toMatchObject({
      title: "My revision", expectedUpdatedAt: latest.updatedAt,
    });
  });

  it("validates publication, then confirms and publishes an existing draft", async () => {
    const saved = vi.fn();
    const updated = { ...draft, updatedAt: "2026-12-02T00:00:00Z" };
    const published = { ...updated, publicationStatus: "published" };
    fetchApi.mockResolvedValueOnce(Response.json({ data: updated }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: published }));
    render(<EventFormWorkspace {...props} mode="edit" initialEvent={draft} onSaved={saved} />);
    change("event-end", "2099-01-02T08:00");
    fireEvent.click(button("Publish"));
    expect(screen.getByText("End time must be after the start time.")).toBeTruthy();
    expect(fetchApi).not.toHaveBeenCalled();
    change("event-end", "2099-01-02T10:00");
    fireEvent.click(button("Publish"));
    fireEvent.click(button("Confirm & publish"));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(published, "Event published to the student feed.", undefined));
    expect(fetchApi).toHaveBeenLastCalledWith(`/api/organizer/events/${draft.id}/publish`, expect.objectContaining({
      method: "POST", body: JSON.stringify({ expectedUpdatedAt: updated.updatedAt }),
    }));
  });

  it("preserves the server's new edit version when saving succeeds but publishing fails", async () => {
    const saved = vi.fn();
    const updated = { ...draft, updatedAt: "2026-12-02T00:00:00Z" };
    const published = { ...updated, publicationStatus: "published" };
    fetchApi.mockResolvedValueOnce(Response.json({ data: updated }));
    fetchApi.mockResolvedValueOnce(Response.json({
      error: { message: "Provide a venue to publish", fieldErrors: { locationName: "Venue details are required." } },
    }, { status: 400 }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: updated }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: published }));
    render(<EventFormWorkspace {...props} mode="edit" initialEvent={draft} onSaved={saved} />);
    fireEvent.click(button("Publish"));
    fireEvent.click(button("Confirm & publish"));
    expect(await screen.findByText("Provide a venue to publish")).toBeTruthy();
    expect(screen.getByText("Venue details are required.")).toBeTruthy();
    expect(saved).not.toHaveBeenCalled();
    change("event-location-name", "Room 105");
    fireEvent.click(button("Publish"));
    fireEvent.click(button("Confirm & publish"));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(published, "Event published to the student feed.", undefined));
    expect(JSON.parse(String(fetchApi.mock.calls[2][1]?.body))).toMatchObject({
      expectedUpdatedAt: updated.updatedAt, locationName: "Room 105",
    });
  });

  it("shows a schedule update notice when editing a published event", async () => {
    const initial = { ...draft, publicationStatus: "published" as const };
    const updated = { ...initial, locationName: "New venue" };
    const sideEffects = { scheduleOrVenueChanged: true, affectedCalendarLinks: 3 };
    fetchApi.mockResolvedValue(Response.json({ data: updated, sideEffects }));
    const saved = vi.fn();
    render(<EventFormWorkspace {...props} mode="edit" initialEvent={initial} onSaved={saved} />);
    change("event-location-name", updated.locationName);
    fireEvent.click(button("Save changes"));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(updated,
      "Event updated. 3 synced Google Calendar link(s) queued for update.", sideEffects));
    expect(fetchApi).toHaveBeenCalledOnce();
  });

  it("validates banner file types, accepts a preview, and removes the banner from the save payload", async () => {
    const saved = vi.fn();
    fetchApi.mockResolvedValueOnce(Response.json({ data: { url: "/api/media/preview" } }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: draft }));
    render(<EventFormWorkspace {...props} mode="create" onSaved={saved} />);
    const banner = screen.getByLabelText("Upload event banner image");
    fireEvent.change(banner, { target: { files: [new File(["text"], "notes.txt", { type: "text/plain" })] } });
    expect(screen.getByText(/Unsupported image format/)).toBeTruthy();
    expect(fetchApi).not.toHaveBeenCalled();
    fireEvent.change(banner, { target: { files: [new File(["fixture"], "cover.png", { type: "image/png" })] } });
    expect(await screen.findByText(/Banner attached/)).toBeTruthy();
    expect((fetchApi.mock.calls[0][1]?.body as FormData).get("purpose")).toBe("event_banner");
    fireEvent.click(button("Remove"));
    expect(screen.queryByText(/Banner attached/)).toBeNull();
    change("event-title", draft.title);
    fireEvent.click(button("Save as draft"));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect(JSON.parse(String(fetchApi.mock.lastCall?.[1]?.body))).toMatchObject({ bannerUrl: null });
  });

  it("keeps draft edits after a network failure and retries from the same form", async () => {
    fetchApi.mockRejectedValueOnce(new Error("Connection lost"));
    fetchApi.mockResolvedValueOnce(Response.json({ data: draft }));
    render(<EventFormWorkspace {...props} mode="create" />);
    change("event-title", draft.title);
    fireEvent.click(button("Save as draft"));
    expect(await screen.findByText("Network error while saving event.")).toBeTruthy();
    expect(input("event-title").value).toBe(draft.title);
    fireEvent.click(button("Save as draft"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/organizer/events/event-1?notice=Draft%20saved."));
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("adds an uploaded photo as a staged resource and recovers from an upload rejection", async () => {
    fetchApi.mockResolvedValueOnce(Response.json({ error: { message: "Storage temporarily unavailable" } }, { status: 503 }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: { url: "/api/media/12345678-1234-4123-8123-123456789012" } }));
    fetchApi.mockResolvedValueOnce(Response.json({ data: draft }));
    const saved = vi.fn();
    const view = render(<EventFormWorkspace {...props} mode="create" onSaved={saved} />);
    change("event-title", draft.title);
    change("staged-res-type", "photos");
    const upload = view.container.querySelector<HTMLInputElement>('section[aria-labelledby="sec-resources"] input[type="file"]')!;
    const photo = new File(["fixture"], "Team photo.png", { type: "image/png" });
    fireEvent.change(upload, { target: { files: [photo] } });
    expect(await screen.findByText("Storage temporarily unavailable")).toBeTruthy();
    expect(input("staged-res-title").value).toBe("");
    fireEvent.change(upload, { target: { files: [photo] } });
    await waitFor(() => expect(input("staged-res-title").value).toBe("Team photo"));
    fireEvent.click(button("Add resource"));
    fireEvent.click(button("Save as draft"));
    await waitFor(() => expect(saved).toHaveBeenCalledOnce());
    expect((fetchApi.mock.calls[1][1]?.body as FormData).get("purpose")).toBe("event_photo");
    expect(JSON.parse(String(fetchApi.mock.lastCall?.[1]?.body))).toMatchObject({ resources: [{
      resourceType: "photos", title: "Team photo", url: "/api/media/12345678-1234-4123-8123-123456789012",
    }] });
  });

  it("preserves archived dates while saving updates to the published recap", async () => {
    const archived = { ...draft, isArchived: true, publicationStatus: "published" as const,
      lifecycle: "archived" as const, startAt: "2020-01-01T01:00:00Z", endAt: "2020-01-01T02:00:00Z" };
    const changed = { ...archived, description: "The workshop recap is available." };
    fetchApi.mockResolvedValueOnce(Response.json({ data: changed }));
    const saved = vi.fn();
    render(<EventFormWorkspace {...props} mode="edit" initialEvent={archived} onSaved={saved} />);
    expect(screen.getByText(/this published event has already ended/i)).toBeTruthy();
    expect(input("event-start").disabled).toBe(true);
    expect(input("event-end").disabled).toBe(true);
    change("event-description", changed.description);
    fireEvent.click(button("Save changes"));
    await waitFor(() => expect(saved).toHaveBeenCalledWith(changed, "Event changes saved.", undefined));
    expect(JSON.parse(String(fetchApi.mock.lastCall?.[1]?.body))).toMatchObject({
      startAt: new Date(archived.startAt).toISOString(), endAt: new Date(archived.endAt).toISOString(),
      description: changed.description,
    });
  });
});

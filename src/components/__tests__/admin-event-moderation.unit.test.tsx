// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { club, draft } from "../../../tests/unit/event-fixtures";
import AdminEventModeration from "../admin/AdminEventModeration";
import "../../../tests/unit/dialog";

const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const published = { ...draft, id: "public-1", title: "Campus workshop", publicationStatus: "published", club };
const cancelled = { ...draft, id: "cancelled-1", title: "Cancelled workshop", publicationStatus: "cancelled" };
const list = () => Response.json({ data: [published, draft, cancelled], clubs: [club], meta: { totalPages: 2, total: 25 } });
const unavailable = (message: string) => Response.json({ error: { message } }, { status: 503 });

beforeEach(() => {
  fetchApi.mockReset().mockImplementation(async () => list());
  vi.stubGlobal("fetch", fetchApi);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdminEventModeration", () => {
  it("recovers from a load failure and sends filters with the page reset", async () => {
    fetchApi.mockResolvedValueOnce(unavailable("Events unavailable"));
    render(<AdminEventModeration onStatusNotice={vi.fn()} />);
    expect(await screen.findByRole("alert")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Page 1 of 2")).toBeTruthy();
    await waitFor(() => expect((screen.getByRole("button", { name: "Next" }) as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() => expect(fetchApi.mock.lastCall?.[0]).toBe("/api/admin/events?page=2"));
    fireEvent.change(screen.getByLabelText("Search event title or club"), { target: { value: "  Robotics  " } });
    fireEvent.change(screen.getByLabelText("Club"), { target: { value: club.id } });
    fireEvent.change(screen.getByLabelText("Schedule"), { target: { value: "upcoming" } });
    fireEvent.click(screen.getByRole("button", { name: "Published" }));
    await waitFor(() => expect(fetchApi.mock.lastCall?.[0]).toBe("/api/admin/events?search=Robotics&clubId=club-1&status=published&lifecycle=upcoming&page=1"));
    expect(screen.getByText("Page 1 of 2")).toBeTruthy();
  });

  it.each([
    { action: "Cancel", method: "PATCH", body: { action: "cancel", reason: "Policy decision" }, notice: 'Cancelled "Campus workshop"' },
    { action: "Delete", method: "DELETE", body: { reason: "Policy decision" }, notice: 'Removed "Campus workshop"' },
  ])("requires a reason to $action, and preserves it when the server rejects the request", async ({ action, method, body, notice }) => {
    const notify = vi.fn();
    let submitted = 0;
    fetchApi.mockImplementation(async (_url, options) => {
      if (options?.method === method) {
        return submitted++ === 0
          ? unavailable("Please try again")
          : Response.json({ emailDelivery: { recipientCount: 2 } });
      }
      return list();
    });
    render(<AdminEventModeration onStatusNotice={notify} />);
    const row = await screen.findByRole("row", { name: /Campus workshop/ });
    fireEvent.click(within(row).getByRole("button", { name: action }));
    const dialog = within(screen.getByRole("dialog"));
    const submit = dialog.getByRole("button", { name: new RegExp(`^${action} event$`, "i") }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    const reason = dialog.getByLabelText(/reason/i) as HTMLTextAreaElement;
    fireEvent.change(reason, { target: { value: "  Policy decision  " } });
    fireEvent.click(submit);
    expect(await dialog.findByText("Please try again")).toBeTruthy();
    expect(reason.value).toBe("  Policy decision  ");
    expect(notify).not.toHaveBeenCalled();
    fireEvent.click(submit);
    await waitFor(() => expect(notify).toHaveBeenCalledWith(expect.stringContaining(notice)));
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("2 club organizer(s)"));
    expect(fetchApi).toHaveBeenCalledWith("/api/admin/events/public-1", expect.objectContaining({ method, body: JSON.stringify(body) }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

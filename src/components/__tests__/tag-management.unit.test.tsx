// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminTagManagement from "../admin/AdminTagManagement";
import type { AdminTagDto } from "@/server/admin-tags";
import "../../../tests/unit/dialog";

const time = "2026-12-28T03:00:00Z";
const managed: AdminTagDto = { id: "tag-1", slug: "robotics", name: "Robotics", color: "#2563EB", description: null, isActive: true,
  isSystem: false, eventCount: 2, subscriberCount: 1, createdAt: time, updatedAt: time };
const fixed = { ...managed, id: "drl", slug: "drl", name: "DRL", isSystem: true };
const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const change = (id: string, value: string) => fireEvent.change(document.getElementById(id)!, { target: { value } });
const error = (message: string) => Response.json({ error: { message } }, { status: 409 });

beforeEach(() => {
  fetchApi.mockReset();
  vi.stubGlobal("fetch", fetchApi);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdminTagManagement", () => {
  it("retries loading and updates the live tag preview before adding a custom tag", async () => {
    let created = false;
    let loads = 0;
    fetchApi.mockImplementation(async (_url, options) => {
      if (options?.method === "POST") {
        created = true;
        return Response.json({ data: managed });
      }
      if (loads++ === 0) return error("Tag catalog unavailable");
      return Response.json({ data: created ? [fixed, managed] : [fixed] });
    });
    const notice = vi.fn();
    render(<AdminTagManagement onStatusNotice={notice} />);
    expect(await screen.findByText("Tag catalog unavailable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect((await screen.findAllByText("DRL")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Delete DRL" })).toBeNull();
    change("tag-create-name", "  Robotics  ");
    change("tag-create-color", "#123ABC");
    expect(screen.getByTestId("tag-live-preview").textContent).toBe("Robotics");
    fireEvent.click(screen.getByRole("button", { name: "Save tag" }));
    await waitFor(() => expect(notice).toHaveBeenCalledWith("Tag taxonomy saved successfully."));
    expect(fetchApi).toHaveBeenCalledWith("/api/admin/tags", expect.objectContaining({
      method: "POST", body: JSON.stringify({ name: "Robotics", color: "#123ABC", description: null }),
    }));
    expect((await screen.findAllByRole("button", { name: "Rename Robotics" })).length).toBeGreaterThan(0);
  });

  it("shows failed rename errors and deactivates an in-use tag before reactivating it", async () => {
    let row = managed;
    let renameAttempt = 0;
    fetchApi.mockImplementation(async (_url, options) => {
      if (options?.method === "PATCH") {
        const body = JSON.parse(String(options.body));
        if (body.name && renameAttempt++ === 0) return error("This tag name already exists");
        row = { ...row, ...body };
      }
      if (options?.method === "DELETE") row = { ...row, isActive: false };
      return Response.json({ data: [row] });
    });
    const notice = vi.fn();
    render(<AdminTagManagement onStatusNotice={notice} />);
    fireEvent.click((await screen.findAllByRole("button", { name: "Rename Robotics" }))[0]);
    const rename = within(screen.getByRole("dialog", { name: "Rename tag" }));
    change("rename-tag-name", "Robotics Lab");
    fireEvent.click(rename.getByRole("button", { name: "Rename" }));
    expect(await rename.findByText("This tag name already exists")).toBeTruthy();
    fireEvent.click(rename.getByRole("button", { name: "Rename" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Delete Robotics Lab" }))[0]);
    const deletion = within(screen.getByRole("dialog", { name: "Delete tag" }));
    expect(deletion.getByText(/2 events and 1 student subscription use this tag/)).toBeTruthy();
    fireEvent.click(deletion.getByRole("button", { name: "Deactivate tag" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Activate Robotics Lab" }))[0]);
    await waitFor(() => expect(notice).toHaveBeenCalledWith('Tag "Robotics Lab" reactivated.'));
    expect(fetchApi).toHaveBeenCalledWith(`/api/admin/tags/${managed.id}`, expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ isActive: true }),
    }));
  });
});

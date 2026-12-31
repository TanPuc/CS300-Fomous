// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminDashboard from "../admin/AdminDashboard";
import type { AdminDirectoryUserDto } from "../admin/EditUserDialog";
import "../../../tests/unit/dialog";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));

const time = "2026-12-20T01:00:00Z";
const student: AdminDirectoryUserDto = {
  id: "student-1", email: "student@example.test", fullName: "Alex Student", studentId: "1234567", faculty: "Computing",
  role: "student", isActive: true, emailVerifiedAt: time, lastLoginAt: null, createdAt: time, updatedAt: time,
};
const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const page = (items: object[], index = 1) => Response.json({ items, total: 30, page: index, limit: 15, totalPages: 2 });
const failure = (message: string) => Response.json({ error: { message } }, { status: 503 });
const renderDashboard = (url = "/admin") => {
  window.history.replaceState(null, "", url);
  return render(<AdminDashboard currentUserId="admin-1" />);
};

beforeEach(() => {
  fetchApi.mockReset().mockResolvedValue(Response.json({}));
  vi.stubGlobal("fetch", fetchApi);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdminDashboard", () => {
  it("retries a failed filtered directory request and resets paging when a filter changes", async () => {
    let userRequests = 0;
    fetchApi.mockImplementation(async (url) => {
      if (url.startsWith("/api/admin/users?")) return userRequests++ === 0 ? failure("Directory unavailable") : page([student], 2);
      if (url.startsWith("/api/admin/clubs?")) return Response.json({ meta: { counts: { pending: 3 } } });
      return Response.json({ counts: { pending: 4 } });
    });
    renderDashboard("/admin?search=Alex&role=student&status=active&page=2");
    expect(await screen.findByText("Directory unavailable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Page 2 of 2")).toBeTruthy();
    expect(screen.getAllByText("Alex Student").length).toBeGreaterThan(0);
    expect(screen.getByRole("tab", { name: /Club Management\s*3/ })).toBeTruthy();
    expect(fetchApi.mock.calls.some(([url]) => url.includes("search=Alex&role=student&status=active") && url.includes("page=2"))).toBe(true);
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "suspended" } });
    expect(new URLSearchParams(window.location.search).get("status")).toBe("suspended");
    expect(new URLSearchParams(window.location.search).has("page")).toBe(false);
  });

  it("requires confirmation before suspending a user and refreshes the directory after saving", async () => {
    let person = student;
    fetchApi.mockImplementation(async (url, options) => {
      if (options?.method === "PATCH") {
        person = { ...student, role: "club_organizer", isActive: false };
        return Response.json({ user: person });
      }
      return url.startsWith("/api/admin/users?") ? page([person]) : Response.json({});
    });
    renderDashboard();
    fireEvent.click((await screen.findAllByRole("button", { name: "Edit User Alex Student" }))[0]);
    const dialog = within(screen.getByRole("dialog"));
    fireEvent.change(dialog.getByLabelText("Role"), { target: { value: "club_organizer" } });
    fireEvent.click(dialog.getByRole("radio", { name: "Suspended" }));
    const save = dialog.getByRole("button", { name: "Save changes" }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(dialog.getByRole("checkbox", { name: /I confirm suspending/ }));
    fireEvent.change(dialog.getByLabelText(/Reason/), { target: { value: "  Membership review  " } });
    fireEvent.click(save);
    expect(await screen.findByText("User role and status updated successfully.")).toBeTruthy();
    expect(fetchApi).toHaveBeenCalledWith(`/api/admin/users/${student.id}`, expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ role: "club_organizer", isActive: false, reason: "Membership review" }),
    }));
    await waitFor(() => expect(screen.getAllByText("Suspended").length).toBeGreaterThan(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it.each([
    { kind: "users", endpoint: "audit-logs", action: "role_and_status_changed", label: "Role & status changed", subject: "Alex Student" },
    { kind: "clubs", endpoint: "club-audit-logs", action: "suspended", label: "Suspended", subject: "Robotics Club" },
    { kind: "events", endpoint: "event-audit-logs", action: "cancelled", label: "Cancelled", subject: "Campus workshop" },
  ])("renders the $kind audit records from the correct endpoint", async ({ kind, endpoint, action, label, subject }) => {
    const row = {
      id: "audit-1", action, actorNameSnapshot: "Campus Admin", actorEmailSnapshot: "admin@example.test", actorRole: "platform_admin",
      targetNameSnapshot: "Alex Student", targetEmailSnapshot: student.email, clubNameSnapshot: "Robotics Club",
      eventTitleSnapshot: "Campus workshop", createdAt: time, reason: "Policy review", metadata: { emailDelivery: { recipientCount: 2 } },
      previousRole: "student", newRole: "club_organizer", previousIsActive: true, newIsActive: false,
    };
    fetchApi.mockImplementation(async (url) => url.startsWith(`/api/admin/${endpoint}?`) ? page([row]) : Response.json({}));
    renderDashboard(`/admin?tab=audit-log&auditKind=${kind}&auditSearch=policy&action=${action}`);
    expect((await screen.findAllByText(subject)).length).toBeGreaterThan(0);
    expect(screen.getAllByText(label).length).toBeGreaterThan(0);
    expect(screen.getAllByText("Policy review").length).toBeGreaterThan(0);
    expect(fetchApi).toHaveBeenCalledWith(`/api/admin/${endpoint}?search=policy&action=${action}&page=1`, expect.objectContaining({ cache: "no-store" }));
    if (kind === "events") expect(screen.getByText("Emailed 2 organizer contact(s)")).toBeTruthy();
  });

  it("preserves the edited values when the authorization service rejects a role change", async () => {
    let requests = 0;
    fetchApi.mockImplementation(async (url, options) => {
      if (options?.method === "PATCH") {
        return requests++ === 0
          ? failure("Authorization service unavailable")
          : Response.json({ user: { ...student, role: "club_organizer" } });
      }
      return url.startsWith("/api/admin/users?") ? page([student]) : Response.json({});
    });
    renderDashboard();
    fireEvent.click((await screen.findAllByRole("button", { name: "Edit User Alex Student" }))[0]);
    const dialog = within(screen.getByRole("dialog"));
    const role = dialog.getByLabelText("Role") as HTMLSelectElement;
    fireEvent.change(role, { target: { value: "club_organizer" } });
    fireEvent.change(dialog.getByLabelText(/Reason/), { target: { value: "Run robotics workshops" } });
    fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));
    expect(await dialog.findByText("Authorization service unavailable")).toBeTruthy();
    expect(role.value).toBe("club_organizer");
    expect((dialog.getByLabelText(/Reason/) as HTMLTextAreaElement).value).toBe("Run robotics workshops");
    fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("User role updated successfully.")).toBeTruthy();
    expect(requests).toBe(2);
  });

  it("retries a failed audit query, switches the audit category, and clears incompatible filters", async () => {
    let attempts = 0;
    fetchApi.mockImplementation(async (url) => {
      if (url.startsWith("/api/admin/event-audit-logs?")) {
        return attempts++ === 0 ? failure("Audit history unavailable") : page([], 2);
      }
      if (url.startsWith("/api/admin/club-audit-logs?")) return page([]);
      return Response.json({});
    });
    const view = renderDashboard("/admin?tab=audit-log&auditKind=events&action=cancelled&auditPage=2");
    expect(await screen.findByText("Audit history unavailable")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("No event audit entries found")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /club governance/i }));
    const query = new URLSearchParams(window.location.search);
    expect(query.get("auditKind")).toBe("clubs");
    expect(query.has("action")).toBe(false);
    expect(query.has("auditPage")).toBe(false);
    view.rerender(<AdminDashboard currentUserId="admin-1" />);
    expect(await screen.findByText("No club governance entries found")).toBeTruthy();
  });

  it("wraps keyboard focus from the first admin tab to the last", () => {
    renderDashboard();
    const tabs = within(screen.getByRole("tablist", { name: "Admin sections" })).getAllByRole("tab");
    fireEvent.keyDown(tabs[0], { key: "ArrowLeft" });
    expect(document.activeElement).toBe(tabs.at(-1));
    expect(new URLSearchParams(window.location.search).get("tab")).toBe("audit-log");
    fireEvent.keyDown(tabs.at(-1)!, { key: "ArrowRight" });
    expect(document.activeElement).toBe(tabs[0]);
    expect(new URLSearchParams(window.location.search).has("tab")).toBe(false);
  });
});

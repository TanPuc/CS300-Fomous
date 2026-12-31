// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AdminClubDto, ClubCandidateUserDto, ClubMemberDto, OrganizerClubDto } from "@/lib/clubs/types";
import { ClubFormDialog, ClubModerationDialog } from "../admin/AdminClubDialogs";
import AdminClubManagement from "../admin/AdminClubManagement";
import OrganizerClubManageView from "../organizer/OrganizerClubManageView";
import OrganizerClubsSection from "../organizer/OrganizerClubsSection";
import { draft } from "../../../tests/unit/event-fixtures";
import "../../../tests/unit/dialog";

const navigation = vi.hoisted(() => ({ search: new URLSearchParams(), replace: vi.fn() }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => navigation.search,
  usePathname: () => "/organizer/clubs/club-1",
  useRouter: () => ({ replace: navigation.replace }),
}));

const club: OrganizerClubDto = {
  id: "club-1", name: "Robotics Club", slug: "robotics", status: "verified",
  category: null, description: null, logoUrl: null, websiteUrl: null, contactEmail: null,
  feedSource: null, statusReason: null, verifiedAt: null, suspendedAt: null,
  createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z",
  memberCount: 0, organizerCount: 0, subscriberCount: 3, publishedEventCount: 1, organizers: [],
};
const adminClub: AdminClubDto = { ...club, eventCount: 1 };
const candidate: ClubCandidateUserDto = {
  id: "student-1", fullName: "Alex Student", email: "alex@example.test",
  studentId: "1234567", faculty: "FIT", platformRole: "student", existingClubRole: null,
};
const member: ClubMemberDto = {
  membershipId: "member-1", clubId: club.id, userId: candidate.id, clubRole: "member",
  memberTitle: "Logistics", notes: null, grantedAt: club.createdAt,
  fullName: candidate.fullName, email: candidate.email, studentId: candidate.studentId,
  faculty: candidate.faculty, platformRole: "student", isActive: true,
};

const fetchApi = vi.fn<(url: string, options?: RequestInit) => Promise<Response>>();
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const change = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const ok = (data: object) => Response.json(data);
const error = (message: string, fieldErrors?: Record<string, string>) =>
  Response.json({ error: { message, fieldErrors } }, { status: 422 });

beforeEach(() => {
  navigation.search = new URLSearchParams();
  fetchApi.mockReset();
  vi.stubGlobal("fetch", fetchApi);
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("OrganizerClubManageView", () => {
  it("saves a profile after displaying the server's field validation error", async () => {
    navigation.search = new URLSearchParams("tab=profile");
    fetchApi.mockResolvedValueOnce(error("Check your settings", { websiteUrl: "Use an HTTPS URL" }));
    fetchApi.mockResolvedValueOnce(ok({ data: { ...club, name: "Campus Robotics", websiteUrl: "https://example.test" } }));
    render(<OrganizerClubManageView initialClub={club} />);

    change(/^Club Name/i, "Campus Robotics");
    change(/^Website URL/i, "http://example.test");
    fireEvent.click(button("Save Club Profile"));
    expect(await screen.findByText("Use an HTTPS URL")).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Robotics Club" })).toBeTruthy();

    change(/^Website URL/i, "https://example.test");
    fireEvent.click(button("Save Club Profile"));
    expect(await screen.findByRole("heading", { name: "Campus Robotics" })).toBeTruthy();
    expect(fetchApi).toHaveBeenLastCalledWith(`/api/organizer/clubs/${club.id}`, expect.objectContaining({
      method: "PATCH", body: expect.stringContaining('"websiteUrl":"https://example.test"'),
    }));
    fireEvent.click(button("Dismiss"));
    expect(screen.queryByText("Saved club profile changes.")).toBeNull();
    fireEvent.click(button("Members Roster"));
    expect(navigation.replace).toHaveBeenCalledWith("/organizer/clubs/club-1", { scroll: false });
  });

  it("finds an eligible student, adds and updates their roster entry, and confirms removal", async () => {
    let roster: ClubMemberDto[] = [];
    fetchApi.mockImplementation(async (url, options) => {
      if (url.includes("member-candidates")) return ok({ data: [candidate, { ...candidate, id: "student-2", fullName: "Existing Student", existingClubRole: "member" }] });
      if (options?.method === "POST") roster = [member];
      if (options?.method === "PATCH") roster = [{ ...member, memberTitle: "Coordinator" }];
      if (options?.method === "DELETE") roster = [];
      return ok({ data: roster });
    });
    render(<OrganizerClubManageView initialClub={club} />);

    fireEvent.click(button(/Add Student/));
    change(/Search student by/, "student");
    const addDialog = screen.getByRole("dialog");
    const existing = await within(addDialog).findByRole("button", { name: /Existing Student/ });
    expect((existing as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(addDialog).getByRole("button", { name: /Alex Student/ }));
    change(/Title \/ Committee Role/, " Logistics ");
    change(/Internal Notes/, " New member ");
    fireEvent.click(within(addDialog).getByRole("button", { name: "Add to Roster" }));
    expect(await screen.findByText(/sent welcome notification/)).toBeTruthy();
    expect(fetchApi).toHaveBeenCalledWith(`/api/organizer/clubs/${club.id}/members`, expect.objectContaining({
      method: "POST", body: JSON.stringify({ userId: candidate.id, memberTitle: "Logistics", notes: "New member" }),
    }));

    fireEvent.click((await screen.findAllByRole("button", { name: "Edit Title" }))[0]);
    change(/Title \/ Committee Role/, "Coordinator");
    fireEvent.click(button("Save Changes"));
    expect(await screen.findByText(/Updated roster entry for Alex Student/)).toBeTruthy();
    await waitFor(() => expect(screen.getAllByText("Coordinator").length).toBeGreaterThan(0));
    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    fireEvent.click(button("Remove Member"));
    expect(await screen.findByText(/Removed Alex Student from Robotics Club/)).toBeTruthy();
    expect(fetchApi).toHaveBeenCalledWith(`/api/organizer/clubs/${club.id}/members/${member.membershipId}`, { method: "DELETE" });
  });

  it("previews a club announcement and sends it without an event audience when no event is selected", async () => {
    navigation.search = new URLSearchParams("tab=notifications");
    fetchApi.mockImplementation(async (url, options) => {
      if (options?.method === "POST") return ok({ emailDelivery: { recipientCount: 3, sentCount: 0, loggedCount: 3 } });
      return ok(url.includes("preview=1") ? { recipientCount: 3 } : { data: [] });
    });
    render(<OrganizerClubManageView initialClub={club} />);
    change(/Subject/, "Robotics update");
    change(/Message/, "Bring your own laptop to the workshop.");
    fireEvent.click(await screen.findByRole("button", { name: "Send Notification (3)" }));
    expect(await screen.findByText(/dispatched to 3 recipient/)).toBeTruthy();
    const send = fetchApi.mock.calls.find(([, options]) => options?.method === "POST");
    expect(JSON.parse(String(send?.[1]?.body))).toMatchObject({
      subject: "Robotics update", message: "Bring your own laptop to the workshop.", eventId: null,
    });
    expect(JSON.parse(String(send?.[1]?.body)).audiences).not.toContain("registrants");
  });

  it("previews registrants for a linked event and preserves the message when sending fails", async () => {
    navigation.search = new URLSearchParams("tab=notifications");
    let sent = false;
    let attempts = 0;
    fetchApi.mockImplementation(async (url, options) => {
      if (url.startsWith("/api/organizer/events?")) {
        return ok({ data: [draft, { ...draft, id: "cancelled", title: "Cancelled event", publicationStatus: "cancelled" }] });
      }
      if (url.includes("preview=1")) return ok({ recipientCount: url.includes("registrants") ? 4 : 2 });
      if (options?.method === "POST") {
        if (attempts++ === 0) return error("Delivery unavailable");
        sent = true;
        return ok({ emailDelivery: { recipientCount: 4, sentCount: 4, loggedCount: 0 } });
      }
      return ok({ data: sent ? [{
        id: "announcement", subject: "Workshop venue changed", eventTitle: draft.title, audience: ["members", "registrants"],
        recipientCount: 4, emailsSent: 4, emailsLogged: 0, emailsFailed: 0, senderNameSnapshot: "Alex Organizer", createdAt: club.createdAt,
      }] : [] });
    });
    render(<OrganizerClubManageView initialClub={club} />);
    const registrants = screen.getByRole("checkbox", { name: "Event Registrants" }) as HTMLInputElement;
    expect(registrants.disabled).toBe(true);
    expect(await screen.findByRole("option", { name: /Robotics workshop/ })).toBeTruthy();
    expect(screen.queryByRole("option", { name: /Cancelled event/ })).toBeNull();
    change("Link an event (optional)", draft.id);
    expect((screen.getByLabelText(/Subject/) as HTMLInputElement).value).toBe(`Update: ${draft.title}`);
    fireEvent.click(registrants);
    change(/Subject/, "Workshop venue changed");
    change(/Message/, "The workshop will be held at the main campus.");
    fireEvent.click(await screen.findByRole("button", { name: "Send Notification (4)" }));
    expect(await screen.findByText("Delivery unavailable")).toBeTruthy();
    expect((screen.getByLabelText(/Message/) as HTMLTextAreaElement).value).toContain("main campus");
    fireEvent.click(button("Send Notification (4)"));
    expect(await screen.findByText(/dispatched to 4 recipient/)).toBeTruthy();
    expect(await screen.findByText(`Event: ${draft.title}`)).toBeTruthy();
    const send = fetchApi.mock.calls.filter(([, options]) => options?.method === "POST").at(-1);
    expect(JSON.parse(String(send?.[1]?.body))).toMatchObject({
      eventId: draft.id, audiences: expect.arrayContaining(["members", "registrants"]),
    });
  });

  it("resets the roster page when role or search changes and links to a filtered CSV", async () => {
    fetchApi.mockImplementation(async () => ok({ data: [member], meta: { totalPages: 3 } }));
    render(<OrganizerClubManageView initialClub={club} />);
    expect(await screen.findByText("Page 1 of 3")).toBeTruthy();
    fireEvent.click(button("Next"));
    await waitFor(() => expect(fetchApi.mock.lastCall?.[0]).toContain("page=2"));
    fireEvent.click(button("Organizers"));
    change(/Search by name, email/, "  Alex Student  ");
    await waitFor(() => expect(fetchApi.mock.lastCall?.[0]).toContain("role=organizer&search=Alex+Student&page=1&limit=15"));
    expect(screen.getByRole("link", { name: "Export CSV" }).getAttribute("href"))
      .toBe(`/api/organizer/clubs/${club.id}/members?format=csv&search=Alex%20Student`);
  });

  it("keeps roster dialogs open and preserves edits after a stale membership is rejected", async () => {
    fetchApi.mockImplementation(async (url, options) => {
      if (url.includes("member-candidates")) return ok({ data: [candidate] });
      if (options?.method) return new Response("unavailable", { status: 409 });
      return ok({ data: [member] });
    });
    render(<OrganizerClubManageView initialClub={club} />);
    fireEvent.click(button(/Add Student/));
    change(/Search student by/, "Alex");
    fireEvent.click(await screen.findByRole("button", { name: /Alex Student/ }));
    change(/Title \/ Committee Role/, "Outreach");
    fireEvent.click(button("Add to Roster"));
    expect(await screen.findByText("Unable to add student to club.")).toBeTruthy();
    expect((screen.getByLabelText(/Title \/ Committee Role/) as HTMLInputElement).value).toBe("Outreach");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getAllByRole("button", { name: "Edit Title" })[0]);
    change(/Title \/ Committee Role/, "Coordinator");
    fireEvent.click(button("Save Changes"));
    expect(await screen.findByText("Unable to update member details.")).toBeTruthy();
    expect((screen.getByLabelText(/Title \/ Committee Role/) as HTMLInputElement).value).toBe("Coordinator");
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Cancel" }));

    fireEvent.click(screen.getAllByRole("button", { name: "Remove" })[0]);
    fireEvent.click(button("Remove Member"));
    expect(await screen.findByText("Unable to remove member.")).toBeTruthy();
    expect(within(screen.getByRole("dialog")).getByRole("heading").textContent).toContain("Alex Student");
    expect(screen.getAllByText("Logistics").length).toBeGreaterThan(0);
  });

  it("shows the suspension reason and disables profile mutations", () => {
    navigation.search = new URLSearchParams("tab=profile");
    render(<OrganizerClubManageView initialClub={{ ...club, status: "suspended", statusReason: "Verification expired" }} />);
    expect(screen.getByRole("alert").textContent).toContain("Verification expired");
    expect((button("Save Club Profile") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole("link", { name: /Create Event/ })).toBeNull();
    expect(fetchApi).not.toHaveBeenCalled();
  });
});

describe("admin club dialogs", () => {
  it("generates a slug, preserves a custom slug, and submits the newly selected organizer", async () => {
    const saved = vi.fn();
    fetchApi.mockImplementation(async (url) => url.includes("/users?")
      ? ok({ items: [{ ...candidate, role: "student", isActive: true }] })
      : ok({ data: { ...adminClub, name: "Robo Society", status: "pending" } }));
    render(<ClubFormDialog club={null} onClose={vi.fn()} onSaved={saved} />);

    change(/^Club name/i, "Campus Robotics");
    expect((screen.getByLabelText("URL slug") as HTMLInputElement).value).toBe("campus-robotics");
    change("URL slug", "robot-society");
    change(/^Club name/i, "Robo Society");
    change("Initial status", "pending");
    change(/Assign organizer by/, "Alex");
    fireEvent.click(await screen.findByRole("button", { name: "Assign" }));
    expect(button("Remove Alex Student as organizer")).toBeTruthy();
    fireEvent.click(button("Create Club"));
    await waitFor(() => expect(saved).toHaveBeenCalledWith('Created club "Robo Society" (pending).'));
    expect(fetchApi).toHaveBeenLastCalledWith("/api/admin/clubs", expect.objectContaining({
      method: "POST", body: expect.stringContaining('"slug":"robot-society"'),
    }));
    const body = JSON.parse(String(fetchApi.mock.lastCall?.[1]?.body));
    expect(body).toMatchObject({ initialStatus: "pending", organizerIds: [candidate.id], elevateStudentsToOrganizer: true });
  });

  it("shows a duplicate name error without calling the save callback", async () => {
    fetchApi.mockResolvedValue(error("Check the club details", { name: "Name already exists" }));
    const saved = vi.fn();
    render(<ClubFormDialog club={adminClub} onClose={vi.fn()} onSaved={saved} />);
    fireEvent.click(button("Save Changes"));
    expect(await screen.findByText("Name already exists")).toBeTruthy();
    expect(saved).not.toHaveBeenCalled();
    expect(fetchApi).toHaveBeenCalledWith(`/api/admin/clubs/${club.id}`, expect.objectContaining({ method: "PATCH" }));
  });

  it("updates assigned organizers on an existing club and keeps them visible when removal fails", async () => {
    const assigned = { userId: candidate.id, membershipId: member.membershipId, fullName: candidate.fullName, email: candidate.email, isActive: true, platformRole: "club_organizer" };
    let removals = 0;
    fetchApi.mockImplementation(async (url, options) => {
      if (url.includes("/users?")) return ok({ items: [{ ...candidate, role: "student", isActive: true }] });
      if (options?.method === "POST") return ok({ data: { ...adminClub, organizers: [assigned] } });
      if (options?.method === "DELETE") return removals++ === 0
        ? error("The organizer could not be removed") : ok({ data: { ...adminClub, organizers: [] } });
      return ok({ data: adminClub });
    });
    render(<ClubFormDialog club={adminClub} onClose={vi.fn()} onSaved={vi.fn()} />);
    change(/Assign organizer by/, "Alex");
    fireEvent.click(await screen.findByRole("button", { name: "Assign" }));
    const remove = await screen.findByRole("button", { name: "Remove Alex Student as organizer" });
    expect(fetchApi).toHaveBeenLastCalledWith(`/api/admin/clubs/${club.id}/organizers`, expect.objectContaining({
      method: "POST", body: JSON.stringify({ userId: candidate.id, elevateIfStudent: true }),
    }));
    fireEvent.click(remove);
    expect(await screen.findByText("The organizer could not be removed")).toBeTruthy();
    expect(remove.isConnected).toBe(true);
    fireEvent.click(remove);
    await waitFor(() => expect(remove.isConnected).toBe(false));
    expect(fetchApi).toHaveBeenLastCalledWith(`/api/admin/clubs/${club.id}/organizers?userId=${candidate.id}`, { method: "DELETE" });
  });

  it("requires a suspension reason, shows failed moderation, and retries with a trimmed reason", async () => {
    fetchApi.mockResolvedValueOnce(error("Moderation was rejected"));
    fetchApi.mockResolvedValueOnce(ok({ emailDelivery: { recipientCount: 2 } }));
    const completed = vi.fn();
    render(<ClubModerationDialog club={adminClub} action="suspend" onClose={vi.fn()} onCompleted={completed} />);
    expect((button("Suspend Club") as HTMLButtonElement).disabled).toBe(true);
    change(/Suspension reason/, "  Verification expired  ");
    fireEvent.click(button("Suspend Club"));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Moderation was rejected");
    expect(completed).not.toHaveBeenCalled();
    fireEvent.click(button("Suspend Club"));
    await waitFor(() => expect(completed).toHaveBeenCalledWith('Suspended "Robotics Club" and notified 2 organizer contact(s) by email.'));
    expect(fetchApi).toHaveBeenLastCalledWith(`/api/admin/clubs/${club.id}`, expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ action: "suspend", reason: "Verification expired" }),
    }));
  });
});

describe("AdminClubManagement", () => {
  const pending = { ...adminClub, id: "pending", name: "New Robotics Club", status: "pending" };
  const suspended = { ...adminClub, id: "suspended", name: "Archived Robotics Club", status: "suspended", statusReason: "Verification expired" };
  const counts = { total: 3, pending: 1, verified: 1, suspended: 1 };
  const directory = () => ok({ data: [adminClub, pending, suspended], meta: { counts, total: 3, totalPages: 2 } });

  it("retries a failed directory load and resets pagination after a filtered search", async () => {
    fetchApi.mockImplementation(async () => directory()).mockResolvedValueOnce(error("Directory unavailable"));
    const onCountsChanged = vi.fn();
    render(<AdminClubManagement onStatusNotice={vi.fn()} onCountsChanged={onCountsChanged} />);
    expect(await screen.findByText("Directory unavailable")).toBeTruthy();
    fireEvent.click(button("Retry"));
    expect(await screen.findByText("Page 1 of 2")).toBeTruthy();
    expect(onCountsChanged).toHaveBeenCalledWith(counts);
    expect(screen.getAllByText(/Verification expired/).length).toBeGreaterThan(0);
    fireEvent.click(button("Next"));
    await waitFor(() => expect((button("Previous") as HTMLButtonElement).disabled).toBe(false));
    fireEvent.click(button("Previous"));
    fireEvent.click(button("Pending"));
    const categories = screen.getByLabelText("Category") as HTMLSelectElement;
    fireEvent.change(categories, { target: { value: categories.options[1].value } });
    change(/Search club name/, "  Robotics  ");
    await waitFor(() => {
      const url = new URL(fetchApi.mock.lastCall?.[0] ?? "/", "https://example.test");
      expect(Object.fromEntries(url.searchParams)).toEqual({ status: "pending", category: categories.options[1].value, page: "1", search: "Robotics" });
    });
  });

  it("verifies a pending club and refreshes the displayed moderation counts", async () => {
    const updated = { ...pending, status: "verified" };
    const updatedCounts = { ...counts, pending: 0, verified: 2 };
    let verified = false;
    fetchApi.mockImplementation(async (_url, request) => {
      if (request?.method === "PATCH") {
        verified = true;
        return ok({ data: updated });
      }
      return verified ? ok({ data: [adminClub, updated, suspended], meta: { counts: updatedCounts } }) : directory();
    });
    const onStatusNotice = vi.fn();
    const onCountsChanged = vi.fn();
    render(<AdminClubManagement onStatusNotice={onStatusNotice} onCountsChanged={onCountsChanged} />);
    const row = await screen.findByRole("row", { name: /New Robotics Club/ });
    fireEvent.click(within(row).getByRole("button", { name: "Approve" }));
    fireEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Approve & Verify" }));
    await waitFor(() => expect(onCountsChanged).toHaveBeenLastCalledWith(updatedCounts));
    expect(onStatusNotice).toHaveBeenCalledWith(expect.stringContaining('Approved "New Robotics Club"'));
    expect(within(row).getByRole("link", { name: "Public page" })).toBeTruthy();
  });
});

describe("OrganizerClubsSection", () => {
  it("recovers the directory and presents governance notices for restricted clubs", async () => {
    fetchApi.mockResolvedValueOnce(error("Directory unavailable"));
    fetchApi.mockResolvedValueOnce(ok({
      data: [
        { ...club, status: "verified" },
        { ...club, id: "pending", name: "Future Club", status: "pending" },
        { ...club, id: "suspended", name: "Paused Club", status: "suspended", statusReason: "Verification expired" },
      ],
      notices: [{
        id: "note-1", clubNameSnapshot: "Paused Club", action: "suspended", actorNameSnapshot: "Campus Admin",
        reason: "Verification expired",
      }],
    }));
    render(<OrganizerClubsSection onStatusNotice={vi.fn()} />);
    expect(await screen.findByText("Directory unavailable")).toBeTruthy();
    fireEvent.click(button("Retry"));
    expect(await screen.findByRole("heading", { name: "Managed Clubs" })).toBeTruthy();
    expect(await screen.findByText("Pending Approval")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Club governance notices" }).textContent).toContain('Campus Admin — "Verification expired"');
    const pendingCard = screen.getByText("Future Club").closest("article")!;
    expect(within(pendingCard).queryByRole("link", { name: /Public Page/ })).toBeNull();
    expect(within(pendingCard).getByRole("link", { name: "Manage Roster" }).getAttribute("href")).toBe("/organizer/clubs/pending?tab=members");
    expect(screen.getByRole("link", { name: /Public Page/ }).getAttribute("href")).toBe("/clubs/robotics");
  });

  it("uploads a logo, preserves a custom slug after validation fails, and refreshes after submission", async () => {
    const pending = { ...club, name: "Robotics volunteers", slug: "custom-robotics", status: "pending" };
    let submitted = 0;
    fetchApi.mockImplementation(async (url, options) => {
      if (url === "/api/media/upload") return ok({ data: { url: "/api/media/club-logo" } });
      if (options?.method === "POST") {
        return submitted++ === 0
          ? error("Check your proposal", { contactEmail: "Choose a campus email address." })
          : ok({ data: pending });
      }
      return ok({ data: submitted > 1 ? [pending] : [] });
    });
    const onStatusNotice = vi.fn();
    const onClubsUpdated = vi.fn();
    render(<OrganizerClubsSection onStatusNotice={onStatusNotice} onClubsUpdated={onClubsUpdated} />);
    expect(await screen.findByText("No club memberships assigned yet")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "+ Propose Club" })[0]);
    const dialog = screen.getByRole("dialog");
    const field = (id: string) => dialog.querySelector<HTMLInputElement>(`#${id}`)!;
    const fill = (id: string, value: string) => fireEvent.change(field(id), { target: { value } });
    fill("prop-club-name", "Campus Robotics");
    expect(field("prop-club-slug").value).toBe("campus-robotics");
    fill("prop-club-slug", pending.slug);
    fill("prop-club-name", pending.name);
    fill("prop-club-email", "wrong@example.test");
    fireEvent.change(dialog.querySelector<HTMLInputElement>('input[type="file"]')!, {
      target: { files: [new File(["fixture"], "logo.png", { type: "image/png" })] },
    });
    await waitFor(() => expect(field("prop-club-logo").value).toBe("/api/media/club-logo"));
    fireEvent.click(button("Submit for Approval"));
    expect(await screen.findByText("Choose a campus email address.")).toBeTruthy();
    expect(field("prop-club-slug").value).toBe(pending.slug);
    fill("prop-club-email", "robotics@hcmus.edu.vn");
    fireEvent.click(button("Submit for Approval"));
    expect(await screen.findByText(pending.name)).toBeTruthy();
    expect(onClubsUpdated).toHaveBeenCalledOnce();
    expect(onStatusNotice).toHaveBeenCalledWith('Submitted "Robotics volunteers" for administrator approval.');
    const submissions = fetchApi.mock.calls.filter(([url, request]) => url === "/api/organizer/clubs" && request?.method === "POST");
    expect(JSON.parse(String(submissions.at(-1)?.[1]?.body))).toMatchObject({
      slug: pending.slug, contactEmail: "robotics@hcmus.edu.vn", logoUrl: "/api/media/club-logo",
    });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

import { GET as listOrganizerClubsRoute, POST as proposeClubRoute } from "@/app/api/organizer/clubs/route";
import {
  GET as getOrganizerClubRoute,
  PATCH as patchOrganizerClubRoute,
} from "@/app/api/organizer/clubs/[id]/route";
import { GET as listMembersRoute, POST as addMemberRoute } from "@/app/api/organizer/clubs/[id]/members/route";
import {
  DELETE as removeMemberRoute,
  PATCH as patchMemberRoute,
} from "@/app/api/organizer/clubs/[id]/members/[membershipId]/route";
import { GET as memberCandidatesRoute } from "@/app/api/organizer/clubs/[id]/member-candidates/route";
import {
  GET as getNotificationRoute,
  POST as sendNotificationRoute,
} from "@/app/api/organizer/clubs/[id]/notifications/route";

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  listOrganizerClubs: vi.fn(),
  getOrganizerClubDetail: vi.fn(),
  updateClubProfileAsOrganizer: vi.fn(),
  proposeClubAsOrganizer: vi.fn(),
  listClubRoster: vi.fn(),
  exportClubRosterCsv: vi.fn(),
  addClubMember: vi.fn(),
  updateClubMember: vi.fn(),
  removeClubMember: vi.fn(),
  searchStudentCandidates: vi.fn(),
  previewClubNotificationAudience: vi.fn(),
  listClubNotificationHistory: vi.fn(),
  sendClubNotification: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({
  getAuthContext: mocks.getAuthContext,
}));

vi.mock("@/server/clubs/clubManagementService", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/clubs/clubManagementService")>();
  return {
    ...actual,
    ClubManagementService: {
      ...actual.ClubManagementService,
      listOrganizerClubs: mocks.listOrganizerClubs,
      getOrganizerClubDetail: mocks.getOrganizerClubDetail,
      updateClubProfileAsOrganizer: mocks.updateClubProfileAsOrganizer,
      proposeClubAsOrganizer: mocks.proposeClubAsOrganizer,
      listClubRoster: mocks.listClubRoster,
      exportClubRosterCsv: mocks.exportClubRosterCsv,
      addClubMember: mocks.addClubMember,
      updateClubMember: mocks.updateClubMember,
      removeClubMember: mocks.removeClubMember,
      searchStudentCandidates: mocks.searchStudentCandidates,
      previewClubNotificationAudience: mocks.previewClubNotificationAudience,
      listClubNotificationHistory: mocks.listClubNotificationHistory,
      sendClubNotification: mocks.sendClubNotification,
    },
  };
});

const clubId = "6bfa812d-9ca0-4bd8-8cb5-55add47c9178";
const membershipId = "91b4972b-acef-4c19-b713-340c729bfb83";
const studentId = "4d7f1a11-7e51-4e78-b67e-7e9f31d81e11";

function asOrganizer() {
  mocks.getAuthContext.mockResolvedValue({
    status: "active",
    role: "club_organizer",
    user: {
      id: "org-1",
      email: "organizer@fomous.local",
      fullName: "Club Organizer",
      role: "club_organizer",
      active: true,
    },
    identity: { sub: "auth0|org" },
    sessionCreatedAt: 1700000000,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAuthContext.mockResolvedValue({ status: "guest", role: "guest" });
});

describe("Organizer Club, Roster & Notification API routes", () => {
  it("blocks students and guests from organizer club routes", async () => {
    const guestRes = await listOrganizerClubsRoute(
      new NextRequest("http://localhost/api/organizer/clubs"),
    );
    expect(guestRes.status).toBe(401);

    mocks.getAuthContext.mockResolvedValueOnce({
      status: "active",
      role: "student",
      user: { id: "stu-1", role: "student" },
    });
    const studentRes = await listOrganizerClubsRoute(
      new NextRequest("http://localhost/api/organizer/clubs"),
    );
    expect(studentRes.status).toBe(403);
  });

  it("proposes a pending club and manages student roster + CSV export", async () => {
    asOrganizer();
    mocks.proposeClubAsOrganizer.mockResolvedValueOnce({
      id: clubId,
      name: "Robotics Lab",
      status: "pending",
    });

    const proposeRes = await proposeClubRoute(
      new NextRequest("http://localhost/api/organizer/clubs", {
        method: "POST",
        body: JSON.stringify({ name: "Robotics Lab" }),
      }),
    );
    expect(proposeRes.status).toBe(201);

    mocks.addClubMember.mockResolvedValueOnce({
      membershipId,
      userId: studentId,
      clubRole: "member",
    });
    const addRes = await addMemberRoute(
      new NextRequest(`http://localhost/api/organizer/clubs/${clubId}/members`, {
        method: "POST",
        body: JSON.stringify({ userId: studentId, memberTitle: "Media" }),
      }),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(addRes.status).toBe(201);

    mocks.exportClubRosterCsv.mockResolvedValueOnce({
      filename: "roster-robotics-lab.csv",
      csv: "Full Name,Email\r\nStudent,student@hcmus.edu.vn",
    });
    const csvRes = await listMembersRoute(
      new NextRequest(
        `http://localhost/api/organizer/clubs/${clubId}/members?format=csv`,
      ),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers.get("content-type")).toContain("text/csv");

    mocks.removeClubMember.mockResolvedValueOnce(undefined);
    const removeRes = await removeMemberRoute(
      new NextRequest(
        `http://localhost/api/organizer/clubs/${clubId}/members/${membershipId}`,
        { method: "DELETE" },
      ),
      { params: Promise.resolve({ id: clubId, membershipId }) },
    );
    expect(removeRes.status).toBe(200);
  });

  it("dispatches manual club notifications and returns 409 when club is suspended", async () => {
    asOrganizer();
    mocks.sendClubNotification.mockResolvedValueOnce({
      announcement: { id: "ann-1", subject: "Meeting tonight" },
      emailDelivery: {
        recipientCount: 4,
        sentCount: 0,
        loggedCount: 4,
        failedCount: 0,
      },
    });

    const okRes = await sendNotificationRoute(
      new NextRequest(
        `http://localhost/api/organizer/clubs/${clubId}/notifications`,
        {
          method: "POST",
          body: JSON.stringify({
            subject: "Meeting tonight",
            message: "Room B4.12 at 18:00",
            audiences: ["members", "subscribers"],
          }),
        },
      ),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(okRes.status).toBe(201);

    const { ClubStateError } = await import(
      "@/server/clubs/clubManagementService"
    );
    mocks.sendClubNotification.mockRejectedValueOnce(
      new ClubStateError(
        "CLUB_NOT_VERIFIED",
        "Suspended clubs cannot send notifications until reactivated.",
      ),
    );
    const blockedRes = await sendNotificationRoute(
      new NextRequest(
        `http://localhost/api/organizer/clubs/${clubId}/notifications`,
        {
          method: "POST",
          body: JSON.stringify({
            subject: "Blocked",
            message: "Should fail",
            audiences: ["members"],
          }),
        },
      ),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(blockedRes.status).toBe(409);
  });

  it("handles club detail/update, member updates/candidate search, and notification preview/history", async () => {
    asOrganizer();

    const badDetail = await getOrganizerClubRoute(
      new NextRequest("http://localhost/api/organizer/clubs/bad-id"),
      { params: Promise.resolve({ id: "bad-id" }) },
    );
    expect(badDetail.status).toBe(400);

    mocks.getOrganizerClubDetail.mockResolvedValueOnce({ id: clubId, name: "AI Club" });
    const detailOk = await getOrganizerClubRoute(
      new NextRequest(`http://localhost/api/organizer/clubs/${clubId}`),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(detailOk.status).toBe(200);

    mocks.updateClubProfileAsOrganizer.mockResolvedValueOnce({
      id: clubId,
      name: "AI Research Club",
    });
    const patchClubOk = await patchOrganizerClubRoute(
      new NextRequest(`http://localhost/api/organizer/clubs/${clubId}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "AI Research Club" }),
      }),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(patchClubOk.status).toBe(200);

    mocks.updateClubMember.mockResolvedValueOnce({
      membershipId,
      memberTitle: "Vice Lead",
    });
    const patchMemberOk = await patchMemberRoute(
      new NextRequest(
        `http://localhost/api/organizer/clubs/${clubId}/members/${membershipId}`,
        {
          method: "PATCH",
          body: JSON.stringify({ memberTitle: "Vice Lead" }),
        },
      ),
      { params: Promise.resolve({ id: clubId, membershipId }) },
    );
    expect(patchMemberOk.status).toBe(200);

    mocks.searchStudentCandidates.mockResolvedValueOnce([
      { id: studentId, fullName: "Nguyen Van A", existingClubRole: null },
    ]);
    const candOk = await memberCandidatesRoute(
      new NextRequest(
        `http://localhost/api/organizer/clubs/${clubId}/member-candidates?q=Nguyen`,
      ),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(candOk.status).toBe(200);
    expect(mocks.searchStudentCandidates).toHaveBeenCalledWith(
      expect.anything(),
      clubId,
      "Nguyen",
    );

    mocks.previewClubNotificationAudience.mockResolvedValueOnce({ recipientCount: 12 });
    const previewRes = await getNotificationRoute(
      new NextRequest(
        `http://localhost/api/organizer/clubs/${clubId}/notifications?preview=1&audiences=members,subscribers`,
      ),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(previewRes.status).toBe(200);
    expect(await previewRes.json()).toEqual({ recipientCount: 12 });

    mocks.listClubNotificationHistory.mockResolvedValueOnce({
      data: [{ id: "ann-1", subject: "Hello" }],
      meta: { total: 1, page: 1, limit: 15, totalPages: 1 },
    });
    const historyRes = await getNotificationRoute(
      new NextRequest(`http://localhost/api/organizer/clubs/${clubId}/notifications`),
      { params: Promise.resolve({ id: clubId }) },
    );
    expect(historyRes.status).toBe(200);
  });
});

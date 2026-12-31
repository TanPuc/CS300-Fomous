import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

import { GET as listEventsRoute, POST as createEventRoute } from "@/app/api/organizer/events/route";
import {
  DELETE as deleteEventRoute,
  PATCH as patchEventRoute,
} from "@/app/api/organizer/events/[id]/route";
import { POST as cancelEventRoute } from "@/app/api/organizer/events/[id]/cancel/route";
import { POST as publishEventRoute } from "@/app/api/organizer/events/[id]/publish/route";
import { GET as registrantsRoute } from "@/app/api/organizer/events/[id]/registrants/route";
import { GET as listResources, POST as addResource } from "@/app/api/organizer/events/[id]/resources/route";
import { PATCH as editResource, DELETE as removeResource } from "@/app/api/organizer/events/[id]/resources/[resourceId]/route";
import { EventPermissionError, EventValidationError } from "@/server/event/eventManagementService";
import {
  DELETE as adminDeleteEventRoute,
  PATCH as adminPatchEventRoute,
} from "@/app/api/admin/events/[id]/route";

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  listManagedEvents: vi.fn(),
  createManagedEvent: vi.fn(),
  updateManagedEvent: vi.fn(),
  publishManagedEvent: vi.fn(),
  deleteManagedEvent: vi.fn(),
  cancelManagedEvent: vi.fn(),
  listManagedEventRegistrants: vi.fn(),
  exportManagedEventRegistrantsCsv: vi.fn(),
  listEventResourcesForManager: vi.fn(),
  addManagedEventResource: vi.fn(),
  updateManagedEventResource: vi.fn(),
  removeManagedEventResource: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({
  getAuthContext: mocks.getAuthContext,
}));

vi.mock("@/server/event/eventManagementService", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/server/event/eventManagementService")>();
  return {
    ...actual,
    EventManagementService: {
      ...actual.EventManagementService,
      listManagedEvents: mocks.listManagedEvents,
      createManagedEvent: mocks.createManagedEvent,
      updateManagedEvent: mocks.updateManagedEvent,
      publishManagedEvent: mocks.publishManagedEvent,
      deleteManagedEvent: mocks.deleteManagedEvent,
      cancelManagedEvent: mocks.cancelManagedEvent,
      listManagedEventRegistrants: mocks.listManagedEventRegistrants,
      exportManagedEventRegistrantsCsv: mocks.exportManagedEventRegistrantsCsv,
      listEventResourcesForManager: mocks.listEventResourcesForManager,
      addManagedEventResource: mocks.addManagedEventResource,
      updateManagedEventResource: mocks.updateManagedEventResource,
      removeManagedEventResource: mocks.removeManagedEventResource,
    },
  };
});

const eventId = "6bfa812d-9ca0-4bd8-8cb5-55add47c9178";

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

function asAdmin() {
  mocks.getAuthContext.mockResolvedValue({
    status: "active",
    role: "platform_admin",
    user: {
      id: "adm-1",
      email: "admin@fomous.local",
      fullName: "Platform Admin",
      role: "platform_admin",
      active: true,
    },
    identity: { sub: "auth0|admin" },
    sessionCreatedAt: 1700000000,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAuthContext.mockResolvedValue({ status: "guest", role: "guest" });
});

describe("Organizer resource routes", () => {
  const resourceId = "16fb9643-9c1d-4a76-ba05-91a2f3c67ad9";
  const context = (id = eventId, resource = resourceId) => ({ params: Promise.resolve({ id, resourceId: resource }) });
  const url = `http://localhost/api/organizer/events/${eventId}/resources`;
  const resource = { id: resourceId, title: "Lecture notes", resourceType: "link", url: "https://example.test/notes" };
  const updated = { ...resource, title: "Updated notes", description: null };
  const request = (method: string, body?: string) => new NextRequest(url, { method, body });

  it("lists, creates, updates, and deletes resources through the organizer routes", async () => {
    asOrganizer();
    mocks.listEventResourcesForManager.mockResolvedValue([resource]);
    mocks.addManagedEventResource.mockResolvedValue(resource);
    mocks.updateManagedEventResource.mockResolvedValue(updated);
    const get = await listResources(request("GET"), context());
    const post = await addResource(request("POST", JSON.stringify(resource)), context());
    const patch = await editResource(request("PATCH", JSON.stringify({ title: updated.title, description: null })), context());
    const remove = await removeResource(request("DELETE"), context());
    expect(get.headers.get("cache-control")).toBe("private, no-store");
    expect(await get.json()).toEqual({ data: [resource] });
    expect(post.status).toBe(201);
    expect(await post.json()).toEqual({ data: resource });
    expect(await patch.json()).toEqual({ data: updated });
    expect(await remove.json()).toEqual({ data: { id: resourceId, deleted: true } });
    expect(mocks.updateManagedEventResource).toHaveBeenCalledWith(
      expect.objectContaining({ id: "org-1" }), eventId, resourceId, { title: updated.title, description: null },
    );
  });

  it.each([
    { method: "GET", handler: listResources },
    { method: "POST", handler: addResource },
    { method: "PATCH", handler: editResource },
    { method: "DELETE", handler: removeResource },
  ])("requires an organizer and a valid event identifier for $method", async ({ method, handler }) => {
    expect((await handler(request(method), context())).status).toBe(401);
    asOrganizer();
    expect((await handler(request(method), context("invalid"))).status).toBe(400);
  });

  it("reports invalid JSON, duplicate resources and organizer access failures", async () => {
    asOrganizer();
    expect(await (await addResource(request("POST", "bad JSON"), context())).json()).toMatchObject({ error: { code: "INVALID_JSON" } });
    expect(await (await editResource(request("PATCH", "bad JSON"), context())).json()).toMatchObject({ error: { code: "INVALID_JSON" } });
    mocks.updateManagedEventResource.mockRejectedValue(new EventValidationError("Duplicate resource", { url: "Already added." }));
    const duplicate = await editResource(request("PATCH", JSON.stringify({ url: resource.url })), context());
    expect(duplicate.status).toBe(400);
    expect(await duplicate.json()).toMatchObject({ error: { message: "Duplicate resource", fieldErrors: { url: "Already added." } } });
    mocks.removeManagedEventResource.mockRejectedValue(new EventPermissionError());
    expect((await removeResource(request("DELETE"), context())).status).toBe(403);
  });
});

describe("Organizer & Admin Event API authorization and flows", () => {
  it("blocks unauthenticated and student users on organizer endpoints", async () => {
    const guestRes = await listEventsRoute(
      new NextRequest("http://localhost/api/organizer/events"),
    );
    expect(guestRes.status).toBe(401);
    expect(guestRes.headers.get("cache-control")).toBe("private, no-store");

    mocks.getAuthContext.mockResolvedValueOnce({
      status: "active",
      role: "student",
      user: { id: "stu-1", role: "student" },
    });
    const studentRes = await listEventsRoute(
      new NextRequest("http://localhost/api/organizer/events"),
    );
    expect(studentRes.status).toBe(403);
    expect(mocks.listManagedEvents).not.toHaveBeenCalled();
  });

  it("creates an event and maps validation field errors to 400", async () => {
    asOrganizer();
    const { EventValidationError } = await import(
      "@/server/event/eventManagementService"
    );
    mocks.createManagedEvent.mockRejectedValueOnce(
      new EventValidationError("Invalid fields", {
        registrationDeadline: "Deadline must be on or before the event starts.",
      }),
    );

    const badRes = await createEventRoute(
      new NextRequest("http://localhost/api/organizer/events", {
        method: "POST",
        body: JSON.stringify({ title: "Test" }),
      }),
    );
    expect(badRes.status).toBe(400);
    const badBody = await badRes.json();
    expect(badBody.error.fieldErrors.registrationDeadline).toContain("Deadline");

    mocks.createManagedEvent.mockResolvedValueOnce({ id: eventId, title: "OK" });
    const okRes = await createEventRoute(
      new NextRequest("http://localhost/api/organizer/events", {
        method: "POST",
        body: JSON.stringify({ title: "OK" }),
      }),
    );
    expect(okRes.status).toBe(201);
  });

  it("returns 409 EVENT_CONCURRENT_EDIT with latestEvent on optimistic lock mismatch", async () => {
    asOrganizer();
    const { ConcurrentEditError } = await import(
      "@/server/event/eventManagementService"
    );
    mocks.updateManagedEvent.mockRejectedValueOnce(
      new ConcurrentEditError({
        latestEvent: { id: eventId, title: "Updated Elsewhere" } as never,
        updatedByName: "Co-organizer",
        updatedAt: "2026-12-15T10:00:00.000Z",
      }),
    );

    const res = await patchEventRoute(
      new NextRequest(`http://localhost/api/organizer/events/${eventId}`, {
        method: "PATCH",
        body: JSON.stringify({ title: "Mine", expectedUpdatedAt: "2026-12-15T09:00:00.000Z" }),
      }),
      { params: Promise.resolve({ id: eventId }) },
    );

    expect(res.status).toBe(409);
    const body = await res.json();
    expect(body.error.code).toBe("EVENT_CONCURRENT_EDIT");
    expect(body.conflict.updatedByName).toBe("Co-organizer");
    expect(body.conflict.latestEvent.title).toBe("Updated Elsewhere");
  });

  it("exports registrants CSV with attachment header", async () => {
    asOrganizer();
    mocks.exportManagedEventRegistrantsCsv.mockResolvedValueOnce({
      filename: "registrants-git-workshop.csv",
      csv: "Student ID,Full Name\r\n22120001,Alice",
    });

    const res = await registrantsRoute(
      new NextRequest(
        `http://localhost/api/organizer/events/${eventId}/registrants?format=csv`,
      ),
      { params: Promise.resolve({ id: eventId }) },
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("content-disposition")).toContain(
      "registrants-git-workshop.csv",
    );
  });

  it("supports organizer cancel & delete, and enforces mandatory reason for admin moderation", async () => {
    asOrganizer();
    mocks.cancelManagedEvent.mockResolvedValueOnce({
      event: { id: eventId, publicationStatus: "cancelled" },
      affectedCalendarLinks: 3,
    });

    const cancelRes = await cancelEventRoute(
      new NextRequest(`http://localhost/api/organizer/events/${eventId}/cancel`, {
        method: "POST",
        body: JSON.stringify({ reason: "Venue conflict" }),
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(cancelRes.status).toBe(200);

    mocks.deleteManagedEvent.mockResolvedValueOnce({
      id: eventId,
      mode: "hard_deleted",
      affectedCalendarLinks: 0,
    });
    const delRes = await deleteEventRoute(
      new NextRequest(`http://localhost/api/organizer/events/${eventId}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(delRes.status).toBe(200);

    // Admin requires reason
    asAdmin();
    const { EventValidationError } = await import(
      "@/server/event/eventManagementService"
    );
    mocks.deleteManagedEvent.mockRejectedValueOnce(
      new EventValidationError("A moderation reason is required.", {
        reason: "Enter a reason to notify the organizing club.",
      }),
    );

    const adminDelBad = await adminDeleteEventRoute(
      new NextRequest(`http://localhost/api/admin/events/${eventId}`, {
        method: "DELETE",
        body: JSON.stringify({ reason: "" }),
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(adminDelBad.status).toBe(400);

    const deliverySummary = {
      recipientCount: 2,
      sentCount: 0,
      loggedCount: 2,
      failedCount: 0,
    };

    mocks.deleteManagedEvent.mockResolvedValueOnce({
      id: eventId,
      mode: "soft_deleted",
      affectedCalendarLinks: 0,
      emailDelivery: deliverySummary,
    });
    const adminDelOk = await adminDeleteEventRoute(
      new NextRequest(`http://localhost/api/admin/events/${eventId}`, {
        method: "DELETE",
        body: JSON.stringify({ reason: "Violates campus rules" }),
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(adminDelOk.status).toBe(200);
    const adminDelBody = await adminDelOk.json();
    expect(adminDelBody.emailDelivery).toEqual(deliverySummary);

    mocks.cancelManagedEvent.mockResolvedValueOnce({
      event: { id: eventId, publicationStatus: "cancelled" },
      affectedCalendarLinks: 1,
      emailDelivery: deliverySummary,
    });
    const adminCancelOk = await adminPatchEventRoute(
      new NextRequest(`http://localhost/api/admin/events/${eventId}`, {
        method: "PATCH",
        body: JSON.stringify({ action: "cancel", reason: "Policy breach" }),
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(adminCancelOk.status).toBe(200);
    const adminCancelBody = await adminCancelOk.json();
    expect(adminCancelBody.emailDelivery).toEqual(deliverySummary);
  });

  it("publishes draft events (UC 3.6.3) and maps invalid UUIDs, validation failures, and state errors", async () => {
    asOrganizer();

    const invalidIdRes = await publishEventRoute(
      new NextRequest("http://localhost/api/organizer/events/bad-id/publish", {
        method: "POST",
      }),
      { params: Promise.resolve({ id: "bad-id" }) },
    );
    expect(invalidIdRes.status).toBe(400);

    const { EventValidationError, EventStateError, ConcurrentEditError } =
      await import("@/server/event/eventManagementService");
    mocks.publishManagedEvent.mockRejectedValueOnce(
      new EventValidationError("Missing required fields", {
        description: "Add description before publishing.",
      }),
    );
    const missingFieldsRes = await publishEventRoute(
      new NextRequest(`http://localhost/api/organizer/events/${eventId}/publish`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(missingFieldsRes.status).toBe(400);

    mocks.publishManagedEvent.mockRejectedValueOnce(
      new EventStateError("CLUB_NOT_VERIFIED", "Only verified clubs can publish."),
    );
    const unverifiedRes = await publishEventRoute(
      new NextRequest(`http://localhost/api/organizer/events/${eventId}/publish`, {
        method: "POST",
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(unverifiedRes.status).toBe(400);
    expect((await unverifiedRes.json()).error.code).toBe("CLUB_NOT_VERIFIED");

    mocks.publishManagedEvent.mockRejectedValueOnce(
      new ConcurrentEditError({
        latestEvent: { id: eventId, title: "Updated Elsewhere" } as never,
        updatedByName: "Co-organizer",
        updatedAt: "2026-12-15T10:00:00.000Z",
      }),
    );
    const conflictRes = await publishEventRoute(
      new NextRequest(`http://localhost/api/organizer/events/${eventId}/publish`, {
        method: "POST",
        body: JSON.stringify({ expectedUpdatedAt: "2026-12-15T08:00:00.000Z" }),
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(conflictRes.status).toBe(409);

    mocks.publishManagedEvent.mockResolvedValueOnce({
      id: eventId,
      publicationStatus: "published",
    });
    const okRes = await publishEventRoute(
      new NextRequest(`http://localhost/api/organizer/events/${eventId}/publish`, {
        method: "POST",
        body: JSON.stringify({ expectedUpdatedAt: "2026-12-15T08:00:00.000Z" }),
      }),
      { params: Promise.resolve({ id: eventId }) },
    );
    expect(okRes.status).toBe(200);
    expect(mocks.publishManagedEvent).toHaveBeenCalledWith(
      expect.anything(),
      eventId,
      "2026-12-15T08:00:00.000Z",
    );
  });
});

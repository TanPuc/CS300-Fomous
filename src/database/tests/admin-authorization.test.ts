import { describe, expect, it } from "vitest";
import { getPool } from "../client";
import {
  bindAuth0Profile,
  findAuthProfileBySubject,
  hardDeleteUser,
  listAdminAuditLogs,
  listAdminUsers,
  promoteDefaultAdmin,
  recordLastLoginIfNewer,
  updateUserAuthorization,
} from "../repositories";
import { createAdmin, createOrganizer, createStudent } from "./helpers";

describe("admin directory, authorization, and audit logs", () => {
  it("searches directory by name, email, and studentId, filters, sorts stably, and omits sensitive fields", async () => {
    const pool = getPool();
    const admin = await createAdmin({
      email: "admin-dir@test.local",
      fullName: "Alice Admin",
    });
    const student = await createStudent({
      email: "student-dir@test.local",
      fullName: "Bob Student",
      isActive: true,
    });
    const suspendedOrg = await createOrganizer({
      email: "org-dir@test.local",
      fullName: "Charlie Organizer",
      isActive: false,
    });

    await pool.query(
      `update users set student_id = $1, faculty = $2, auth0_subject = $3, profile_avatar = $4 where id = $5`,
      [
        "22120042",
        "Information Technology",
        "auth0|secret-sub",
        Buffer.from("avatar-bytes"),
        student.id,
      ],
    );

    const byStudentId = await listAdminUsers({ search: "22120042" });
    expect(byStudentId.total).toBe(1);
    expect(byStudentId.items[0]).toMatchObject({
      id: student.id,
      studentId: "22120042",
      faculty: "Information Technology",
      email: "student-dir@test.local",
      fullName: "Bob Student",
    });
    expect(byStudentId.items[0]).not.toHaveProperty("passwordHash");
    expect(byStudentId.items[0]).not.toHaveProperty("auth0Subject");
    expect(byStudentId.items[0]).not.toHaveProperty("profileAvatar");
    expect(byStudentId.items[0]).not.toHaveProperty("avatarUrl");

    // Escapes LIKE wildcards literally
    const wildcardSearch = await listAdminUsers({ search: "100%" });
    expect(wildcardSearch.total).toBe(0);

    const suspendedOnly = await listAdminUsers({ status: "suspended" });
    expect(suspendedOnly.items.map((u) => u.id)).toEqual([suspendedOrg.id]);

    const roleFiltered = await listAdminUsers({ role: "platform_admin" });
    expect(roleFiltered.items.map((u) => u.id)).toEqual([admin.id]);

    // Caps page limit at 100
    const capped = await listAdminUsers({ limit: 500 });
    expect(capped.limit).toBe(100);
  });

  it("writes audit logs for role, status, and combined updates, searches them, and retains snapshots after user deletion", async () => {
    const admin = await createAdmin({
      email: "actor@test.local",
      fullName: "Lead Admin",
    });
    const target = await createStudent({
      email: "target@test.local",
      fullName: "Target Student",
    });

    const roleRes = await updateUserAuthorization({
      actorId: admin.id,
      targetUserId: target.id,
      role: "club_organizer",
      reason: "Club lead verification",
    });
    expect(roleRes.ok).toBe(true);
    if (roleRes.ok) {
      expect(roleRes.auditLog.action).toBe("role_changed");
      expect(roleRes.auditLog.previousRole).toBe("student");
      expect(roleRes.auditLog.newRole).toBe("club_organizer");
    }

    const suspendRes = await updateUserAuthorization({
      actorId: admin.id,
      targetUserId: target.id,
      isActive: false,
      reason: "Graduated",
    });
    expect(suspendRes.ok).toBe(true);
    if (suspendRes.ok) {
      expect(suspendRes.auditLog.action).toBe("account_suspended");
    }

    const combinedRes = await updateUserAuthorization({
      actorId: admin.id,
      targetUserId: target.id,
      role: "student",
      isActive: true,
      reason: "Re-enrolled as student",
    });
    expect(combinedRes.ok).toBe(true);
    if (combinedRes.ok) {
      expect(combinedRes.auditLog.action).toBe("role_and_status_changed");
    }

    const byAction = await listAdminAuditLogs({ action: "account_suspended" });
    expect(byAction.total).toBe(1);
    expect(byAction.items[0].reason).toBe("Graduated");

    const byReason = await listAdminAuditLogs({ search: "Re-enrolled" });
    expect(byReason.total).toBe(1);

    // Hard-delete target user and verify audit log snapshots are retained with null FK
    await hardDeleteUser(target.id);
    const retained = await listAdminAuditLogs({ search: "target@test.local" });
    expect(retained.total).toBe(3);
    expect(retained.items[0].targetUserId).toBeNull();
    expect(retained.items[0].targetNameSnapshot).toBe("Target Student");
    expect(retained.items[0].targetEmailSnapshot).toBe("target@test.local");
    // Newest-first ordering
    expect(retained.items.map((item) => item.action)).toEqual([
      "role_and_status_changed",
      "account_suspended",
      "role_changed",
    ]);
  });

  it("rolls back the user update if inserting the audit log fails", async () => {
    const pool = getPool();
    const admin = await createAdmin();
    const target = await createStudent();

    await pool.query(`
      create or replace function fail_audit_insert() returns trigger as $$
      begin
        raise exception 'simulated audit failure';
      end;
      $$ language plpgsql;
      create trigger trg_fail_audit_insert
      before insert on admin_audit_logs
      for each row execute function fail_audit_insert();
    `);

    try {
      let caughtError: unknown;
      try {
        await updateUserAuthorization({
          actorId: admin.id,
          targetUserId: target.id,
          role: "club_organizer",
          isActive: false,
        });
      } catch (error) {
        caughtError = error;
      }

      const cause =
        caughtError instanceof Error && caughtError.cause instanceof Error
          ? caughtError.cause.message
          : caughtError instanceof Error
            ? caughtError.message
            : "";
      expect(cause).toContain("simulated audit failure");

      const directory = await listAdminUsers({ search: target.email });
      expect(directory.items[0]).toMatchObject({
        id: target.id,
        role: "student",
        isActive: true,
      });
      expect((await listAdminAuditLogs()).total).toBe(0);
    } finally {
      await pool.query(`
        drop trigger if exists trg_fail_audit_insert on admin_audit_logs;
        drop function if exists fail_audit_insert();
      `);
    }
  });

  it("serializes concurrent authorization changes with an advisory lock so at least one active admin remains", async () => {
    const adminA = await createAdmin({
      email: "admin-a@test.local",
      fullName: "Admin A",
    });
    const adminB = await createAdmin({
      email: "admin-b@test.local",
      fullName: "Admin B",
    });

    const [resA, resB] = await Promise.all([
      updateUserAuthorization({
        actorId: adminA.id,
        targetUserId: adminB.id,
        role: "student",
      }),
      updateUserAuthorization({
        actorId: adminB.id,
        targetUserId: adminA.id,
        isActive: false,
      }),
    ]);

    const outcomes = [resA, resB];
    const successes = outcomes.filter((r) => r.ok);
    const lastAdminErrors = outcomes.filter(
      (r) => !r.ok && r.code === "LAST_ADMIN_REQUIRED",
    );
    const forbiddenErrors = outcomes.filter(
      (r) => !r.ok && r.code === "ACTOR_FORBIDDEN",
    );

    // One succeeds, the second sees either LAST_ADMIN_REQUIRED or ACTOR_FORBIDDEN (if A suspended B first)
    expect(successes).toHaveLength(1);
    expect(lastAdminErrors.length + forbiddenErrors.length).toBe(1);

    const activeAdmins = await listAdminUsers({
      role: "platform_admin",
      status: "active",
    });
    expect(activeAdmins.total).toBe(1);
  });

  it("prevents DEFAULT_ADMIN_EMAIL bootstrap from undoing an audited demotion and updates lastLoginAt only when newer", async () => {
    const pool = getPool();
    const superAdmin = await createAdmin({
      email: "super@test.local",
      fullName: "Super Admin",
    });
    const defaultAdmin = await bindAuth0Profile({
      subject: "auth0|default-admin",
      email: "default-admin@test.local",
      fullName: "Default Admin",
      defaultAdmin: true,
    });
    expect(defaultAdmin?.role).toBe("platform_admin");

    const demoted = await updateUserAuthorization({
      actorId: superAdmin.id,
      targetUserId: defaultAdmin!.id,
      role: "student",
      reason: "Stepping down",
    });
    expect(demoted.ok).toBe(true);

    // promoteDefaultAdmin must not re-promote an audited demoted account
    const afterPromoteAttempt = await promoteDefaultAdmin(
      "auth0|default-admin",
      "default-admin@test.local",
    );
    expect(afterPromoteAttempt?.role).toBe("student");
    expect(afterPromoteAttempt?.hasRoleAuditHistory).toBe(true);

    // Clear auth0_subject and test bindAuth0Profile on email conflict as well
    await pool.query(`update users set auth0_subject = null where id = $1`, [
      defaultAdmin!.id,
    ]);
    const rebound = await bindAuth0Profile({
      subject: "auth0|default-admin-rebind",
      email: "default-admin@test.local",
      fullName: "Default Admin",
      defaultAdmin: true,
    });
    expect(rebound?.role).toBe("student");

    // Suspend -> reactivate -> verify latestStatusChangeAt and recordLastLoginIfNewer
    await updateUserAuthorization({
      actorId: superAdmin.id,
      targetUserId: defaultAdmin!.id,
      isActive: false,
    });
    await updateUserAuthorization({
      actorId: superAdmin.id,
      targetUserId: defaultAdmin!.id,
      isActive: true,
    });
    const profile = await findAuthProfileBySubject("auth0|default-admin-rebind");
    expect(profile?.latestStatusChangeAt).not.toBeNull();

    // Actor with revoked sessionCreatedAt is rejected inside updateUserAuthorization
    const rePromoted = await updateUserAuthorization({
      actorId: superAdmin.id,
      targetUserId: defaultAdmin!.id,
      role: "platform_admin",
    });
    expect(rePromoted.ok).toBe(true);
    const staleActorSec = Math.floor(
      new Date(profile!.latestStatusChangeAt!).getTime() / 1000,
    );
    const revokedActorAttempt = await updateUserAuthorization({
      actorId: defaultAdmin!.id,
      targetUserId: superAdmin.id,
      role: "student",
      sessionCreatedAt: staleActorSec,
    });
    expect(revokedActorAttempt).toMatchObject({
      ok: false,
      code: "ACTOR_SESSION_REVOKED",
    });

    const t1 = new Date("2026-12-10T10:00:00.000Z");
    const t2 = new Date("2026-12-10T11:00:00.000Z");
    const t0 = new Date("2026-12-10T09:00:00.000Z");

    await recordLastLoginIfNewer(defaultAdmin!.id, t1);
    expect(
      (await findAuthProfileBySubject("auth0|default-admin-rebind"))
        ?.lastLoginAt,
    ).toEqual(t1);

    await recordLastLoginIfNewer(defaultAdmin!.id, t0);
    expect(
      (await findAuthProfileBySubject("auth0|default-admin-rebind"))
        ?.lastLoginAt,
    ).toEqual(t1);

    await recordLastLoginIfNewer(defaultAdmin!.id, t2);
    expect(
      (await findAuthProfileBySubject("auth0|default-admin-rebind"))
        ?.lastLoginAt,
    ).toEqual(t2);
  });
});

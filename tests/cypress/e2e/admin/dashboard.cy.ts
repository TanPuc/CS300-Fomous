let sessions: Record<string, string> = {};

function useSessionCookie(key: "admin" | "secondAdmin" | "student") {
  cy.wrap(null, { log: false }).then(() => {
    const cookie = sessions[key];
    if (!cookie) {
      throw new Error(`Missing admin Cypress session cookie "${key}".`);
    }
    cy.setCookie("__session", cookie, { log: false });
  });
}

function expectLogoutRedirect(noticePath: "/account-suspended" | "/session-expired") {
  // Check the top-level navigation. Prefetch requests can also hit the logout stub.
  cy.location().should(({ origin, pathname, search }) => {
    expect(pathname).to.equal("/auth/logout");
    expect(new URLSearchParams(search).get("returnTo")).to.equal(
      new URL(noticePath, origin).href,
    );
  });
}

function clearSessionOnLogoutPage() {
  // The logout stub leaves the cookie in place. Clear it before a notice can
  // prefetch links and refresh the old session cookie.
  cy.location("pathname").should("eq", "/auth/logout");
  cy.clearCookie("__session");
  cy.request({ url: "/auth/profile", failOnStatusCode: false })
    .its("status")
    .should("eq", 401);
}

describe("Admin Dashboard and user authorization", () => {
  before(() => {
    cy.env<{ adminSessions: Record<string, string> }>(["adminSessions"], {
      log: false,
    }).then(({ adminSessions }) => {
      if (!adminSessions) {
        throw new Error("Admin Cypress fixtures are missing. Run pnpm test:e2e:admin.");
      }
      sessions = adminSessions;
    });
  });

  it("recovers the user directory and audit history after service failures using keyboard navigation", () => {
    const failure = { statusCode: 503, body: { error: { message: "Temporarily unavailable" } } };
    useSessionCookie("admin");
    cy.intercept({ method: "GET", pathname: "/api/admin/users", times: 1 }, failure).as("failedUsers");
    cy.visit("/admin");
    cy.wait("@failedUsers");
    cy.contains("Temporarily unavailable").should("be.visible");
    cy.contains("button", /^Retry$/).click();
    cy.contains("table:visible", "Primary Admin").should("be.visible");

    cy.intercept({ method: "GET", pathname: "/api/admin/audit-logs", times: 1 }, failure).as("failedAudit");
    cy.get('#tab-users').focus();
    cy.press(Cypress.Keyboard.Keys.LEFT);
    cy.focused().should("have.id", "tab-audit-log");
    cy.wait("@failedAudit");
    cy.contains("Temporarily unavailable").should("be.visible");
    cy.contains("button", /^Retry$/).click();
    cy.contains("Temporarily unavailable").should("not.exist");
    cy.get("#tab-audit-log").should("have.attr", "aria-selected", "true").focus();
    cy.press(Cypress.Keyboard.Keys.RIGHT);
    cy.focused().should("have.id", "tab-users");
    cy.contains("table:visible", "Primary Admin").should("be.visible");
  });

  it("supports desktop and mobile layouts, filtering, pagination, and keyboard-accessible editing", () => {
    useSessionCookie("admin");
    cy.visit("/admin");
    cy.contains("h1", "Admin Dashboard").should("be.visible");
    cy.contains("button", "Edit User").should("be.visible");

    // Pagination from page 1 (20 rows) to page 2 (3 rows)
    cy.contains("Page 1 of 2").should("be.visible");
    cy.get("table:visible tbody tr").should("have.length", 20);
    cy.contains("button", "Next").click();
    cy.contains("Page 2 of 2").should("be.visible");
    cy.get("table:visible tbody tr").should("have.length", 3);
    cy.contains("button", "Previous").click();
    cy.contains("Page 1 of 2").should("be.visible");

    // Search by student ID and filter preservation after save
    cy.get("#admin-user-search").type("22120088");
    cy.contains("Club Lead").should("be.visible");
    cy.get("#admin-user-role").select("club_organizer");
    cy.get("#admin-user-status").select("active");
    cy.contains("Club Lead").should("be.visible");
    cy.get("table:visible tbody tr").should("have.length", 1);

    // Keyboard focus: open dialog, verify Escape closes and restores focus
    cy.get('button[aria-label="Edit User Club Lead"]:visible').focus().click();
    cy.get('dialog[open]').should("be.visible");
    cy.focused().should("have.id", "edit-user-role");
    cy.press(Cypress.Keyboard.Keys.ESC);
    cy.get('dialog[open]').should("not.exist");
    cy.focused().should("have.attr", "aria-label", "Edit User Club Lead");

    // Self-modification controls disabled for own admin account
    cy.get("#admin-user-search").clear().should("have.value", "");
    cy.get("#admin-user-role").select("all");
    cy.get("#admin-user-status").select("all");
    cy.location("search").should("not.include", "search=");
    cy.get('button[aria-label="Edit User Primary Admin"]:visible').click();
    cy.get('dialog[open]').within(() => {
      cy.get("#edit-user-role").should("be.disabled");
      cy.get('input[name="accountStatus"][value="suspended"]').should(
        "be.disabled",
      );
      cy.contains("You cannot demote your own account.").should("be.visible");
      cy.contains("You cannot suspend your own account.").should("be.visible");
      cy.contains("button", "Close").click();
    });

    // Mobile viewport check
    cy.viewport(390, 844);
    cy.contains("article", "Primary Admin").should("be.visible");
    cy.get('button[aria-label="Edit User Primary Admin"]:visible').should(
      "exist",
    );
    cy.viewport(1280, 1000);
  });

  it("changes a user's role, preserves filters, and records the audit entry", () => {
    useSessionCookie("admin");
    cy.visit("/admin");
    cy.get("#admin-user-search").type("Target Student");
    cy.contains("Target Student").should("be.visible");
    cy.get('button[aria-label="Edit User Target Student"]:visible').click();

    cy.get('dialog[open]').within(() => {
      cy.get("#edit-user-role").select("club_organizer");
      cy.get("#edit-user-reason").type("Appointed club coordinator");
      cy.contains("button", "Save changes").click();
    });

    cy.contains('[role="status"]', "User role updated successfully.").should(
      "be.visible",
    );
    // Filter preserved after save
    cy.get("#admin-user-search").should("have.value", "Target Student");
    cy.contains("td", "Organizer").should("be.visible");

    // Verify Audit Log entry
    cy.get("#tab-audit-log").click();
    cy.contains("#panel-audit-log table span", "Role changed").should(
      "be.visible",
    );
    cy.contains("#panel-audit-log table", "Appointed club coordinator").should(
      "be.visible",
    );
    cy.contains("#panel-audit-log table", "Student → Organizer").should(
      "be.visible",
    );
  });

  it("prevents the remaining administrator from demoting themselves", () => {
    useSessionCookie("admin");
    cy.visit("/admin");
    // Demote Secondary Admin so Primary Admin is the sole active admin
    cy.get("#admin-user-search").type("Secondary Admin");
    cy.contains("Secondary Admin").should("be.visible");
    cy.get('button[aria-label="Edit User Secondary Admin"]:visible').click();
    cy.get('dialog[open]').within(() => {
      cy.get("#edit-user-role").select("student");
      cy.contains("button", "Save changes").click();
    });
    cy.contains('[role="status"]', "User role updated successfully.").should(
      "be.visible",
    );

    cy.get('dialog[open]').should("not.exist");
    cy.contains("tr", "Secondary Admin").within(() => {
      cy.contains("td", "Student").should("be.visible");
    });

    cy.request("/api/admin/users?role=platform_admin&status=active").then(({ body }) => {
      expect(body.total).to.equal(1);
      expect(body.items[0].fullName).to.equal("Primary Admin");
      cy.request({
        method: "PATCH",
        url: `/api/admin/users/${body.items[0].id}/role`,
        body: { role: "student" },
        failOnStatusCode: false,
      }).should(({ status, body }) => {
        expect(status).to.equal(400);
        expect(body.error.code).to.equal("SELF_DEMOTION");
      });
      const primaryId = body.items[0].id;
      useSessionCookie("secondAdmin");
      cy.request({
        method: "PATCH",
        url: `/api/admin/users/${primaryId}/role`,
        body: { role: "student" },
        failOnStatusCode: false,
      }).should(({ status, body }) => {
        expect(status).to.equal(403);
        expect(body.error.code).to.equal("FORBIDDEN");
      });
      useSessionCookie("admin");
      cy.request("/api/admin/users?role=platform_admin&status=active")
        .its("body.items").should("have.length", 1);
    });

    // Restore the second administrator for the remaining fixture-driven tests.
    cy.get('button[aria-label="Edit User Secondary Admin"]:visible').click();
    cy.get('dialog[open]').within(() => {
      cy.get("#edit-user-role").select("platform_admin");
      cy.contains("button", "Save changes").click();
    });
    cy.contains('[role="status"]', "User role updated successfully.").should(
      "be.visible",
    );
  });

  it("suspends and reactivates an account with second-session revocation and fresh-login recovery", () => {
    // 1. Verify student's initial session cookie works before suspension
    useSessionCookie("student");
    cy.request("/auth/profile").its("status").should("eq", 200);
    cy.visit("/profile");
    cy.get("#fullName").should("have.value", "Target Student");

    // 2. As admin, suspend Target Student with explicit confirmation checkbox
    useSessionCookie("admin");
    cy.visit("/admin");
    cy.get("#admin-user-search").type("22120099");
    cy.contains("Target Student").should("be.visible");
    cy.get('button[aria-label="Edit User Target Student"]:visible').click();

    cy.get('dialog[open]').within(() => {
      cy.get('input[name="accountStatus"][value="suspended"]').check();
      cy.contains(
        "Suspending this account will block access immediately",
      ).should("be.visible");
      cy.contains("button", "Save changes").should("be.disabled");
      cy.get('input[type="checkbox"]').check();
      cy.get("#edit-user-reason").type("Policy review");
      cy.contains("button", "Save changes").should("not.be.disabled").click();
    });
    cy.contains('[role="status"]', "Account suspended successfully.").should(
      "be.visible",
    );

    // Verify Audit Log records suspension
    cy.get("#tab-audit-log").click();
    cy.contains("#panel-audit-log table span", "Account suspended").should(
      "be.visible",
    );
    cy.contains("#panel-audit-log table", "Policy review").should("be.visible");

    // 3. Student's pre-suspension cookie is immediately denied & redirected through /auth/logout
    useSessionCookie("student");
    cy.request({ url: "/auth/profile", failOnStatusCode: false }).should(
      (res) => {
        expect(res.status).to.equal(403);
        expect(res.body.error.code).to.equal("ACCOUNT_SUSPENDED");
      },
    );
    cy.request({ url: "/api/profile/avatar", failOnStatusCode: false })
      .its("status")
      .should("eq", 403);
    cy.intercept({ method: "GET", pathname: "/auth/logout" }, {
      statusCode: 200,
      headers: {
        "cache-control": "no-store",
        "content-type": "text/html; charset=utf-8",
      },
      body: "logout intercepted",
    });
    cy.visit("/profile");
    expectLogoutRedirect("/account-suspended");
    cy.visit("/events");
    expectLogoutRedirect("/account-suspended");
    clearSessionOnLogoutPage();
    cy.visit("/account-suspended");
    cy.get('[role="alert"]').should("contain.text", "suspended");

    // Public event pages remain available once signed out
    cy.visit("/events");
    cy.location("pathname").should("eq", "/events");
    cy.contains("h1", "Discover events").should("be.visible");
    cy.contains("a", "Sign in").should("be.visible");

    // 4. Reactivate Target Student as admin
    useSessionCookie("admin");
    cy.visit("/admin?search=22120099");
    cy.contains("Target Student").should("be.visible");
    cy.get('button[aria-label="Edit User Target Student"]:visible').click();
    cy.get('dialog[open]').within(() => {
      cy.get('input[name="accountStatus"][value="active"]').check();
      cy.get("#edit-user-reason").type("Cleared after review");
      cy.contains("button", "Save changes").click();
    });
    cy.contains('[role="status"]', "Account reactivated successfully.").should(
      "be.visible",
    );
    cy.get("#tab-audit-log").click();
    cy.contains("#panel-audit-log table span", "Account reactivated").should(
      "be.visible",
    );
    cy.contains("#panel-audit-log table", "Cleared after review").should(
      "be.visible",
    );

    // 5. Pre-suspension cookie STILL fails after reactivation -> /session-expired
    useSessionCookie("student");
    cy.request({ url: "/auth/profile", failOnStatusCode: false }).should(
      (res) => {
        expect(res.status).to.equal(403);
        expect(res.body.error.code).to.equal("SESSION_REVOKED");
      },
    );
    cy.visit("/profile");
    expectLogoutRedirect("/session-expired");
    clearSessionOnLogoutPage();
    cy.visit("/session-expired");
    cy.get('[role="alert"]').should("contain.text", "no longer valid");

    // 6. Fresh post-reactivation session succeeds and updates lastLoginAt
    cy.task<{ cookie: string; loginAt: string }>(
      "mintAdminTestSession",
      {
        sub: "auth0|target-student",
        email: "target-student@example.test",
        name: "Target Student",
        offsetSeconds: 10,
      },
      { log: false },
    ).then(({ cookie, loginAt }) => {
      cy.setCookie("__session", cookie, { log: false });
      cy.request({ url: "/auth/profile", failOnStatusCode: false }).should(({ status, body }) => {
        expect(status, "fresh student session status").to.equal(200);
        expect(body.sub).to.equal("auth0|target-student");
      });
      cy.visit("/profile");
      cy.get("#fullName").should("have.value", "Target Student");

      cy.visit("/auth/logout");
      clearSessionOnLogoutPage();
      useSessionCookie("admin");
      cy.request("/api/admin/users?search=22120099").its("body.items").should((items) => {
        expect(items).to.have.length(1);
        expect(items[0].lastLoginAt).to.equal(loginAt);
      });
    });
  });
});

const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAD0lEQVQImWNgsO8AIQgFABOyAx0iWncPAAAAAElFTkSuQmCC";
const navbarAvatar = 'a[aria-label="Profile and account settings"] img';

let sessions: Record<string, string> = {};

function signIn(account: string) {
  cy.wrap(null, { log: false }).then(() => {
    const cookie = sessions[account];
    if (!cookie) {
      throw new Error(
        `Missing session cookie for profile fixture "${account}".`,
      );
    }
    cy.setCookie("__session", cookie, { log: false });
  });
}

function chooseImage(contents: string) {
  cy.get('input[type="file"]')
    .should(($input) => {
      const hydrated = Object.keys($input[0]).some((key) =>
        key.startsWith("__reactProps$"),
      );
      expect(hydrated, "ProfileForm hydrated").to.equal(true);
    })
    .selectFile(
      {
        contents: Cypress.Buffer.from(contents, "base64"),
        fileName: "avatar.png",
        mimeType: "image/png",
      },
      { force: true },
    );
}

describe("Profile and account settings", () => {
  before(() => {
    cy.task<Record<string, string>>("ensureProfileFixtures", null, {
      log: false,
    }).then((result) => {
      sessions = result;
    });
  });

  describe("event-page navigation", () => {
    afterEach(() => {
      cy.then(() =>
        Cypress.automation("remote:debugger:protocol", {
          command: "Emulation.setEmulatedMedia",
          params: { features: [] },
        }),
      );
    });

    for (const { path, label, status } of [
      { path: "/events", label: "Feed", status: "Loading events…" },
    ]) {
      it(`shows a light loading screen on the way to ${label}`, () => {
        const navigation = Promise.withResolvers<void>();
        cy.intercept(
          { method: "GET", pathname: path, headers: { rsc: "1" } },
          (req) => {
            if (!req.headers["next-router-prefetch"]) {
              req.continue(() => navigation.promise);
            } else if (req.headers["next-router-segment-prefetch"] !== "/_tree") {
              req.alias = "pagePrefetch";
            }
          },
        );
        signIn("organizer");
        cy.visit("/profile");
        cy.then(() =>
          Cypress.automation("remote:debugger:protocol", {
            command: "Emulation.setEmulatedMedia",
            params: {
              features: [{ name: "prefers-color-scheme", value: "dark" }],
            },
          }),
        );
        // Let the loading screen prefetch while the personalized response is held.
        cy.wait("@pagePrefetch").its("response.statusCode").should("eq", 200);
        cy.contains('nav[aria-label="Main navigation"] a', label).click();
        cy.contains('main [role="status"]', status)
          .should("be.visible")
          .and(($status) => {
            const page = $status[0].closest("main")?.parentElement;
            if (!page) throw new Error("Missing the event loading page");
            const view = page.ownerDocument.defaultView!;
            expect(
              view.matchMedia("(prefers-color-scheme: dark)").matches,
            ).to.equal(true);
            expect(view.getComputedStyle(page).backgroundColor).to.equal(
              "rgb(255, 255, 255)",
            );
            expect(page.getBoundingClientRect().height).to.be.at.least(
              view.innerHeight,
            );
          });
        cy.get('a[href*="/auth/login"]').should("not.exist");
        cy.screenshot(`${label.toLowerCase()}-loading`, { capture: "viewport" });
        cy.then(() => navigation.resolve());
        cy.contains('nav[aria-label="Main navigation"] a', label).should(
          "have.attr",
          "aria-current",
          "page",
        );
        cy.get('nav a[href="/organizer"]').should("exist");
        cy.get('a[aria-label="Profile and account settings"]').should("be.visible");
      });
    }

    it("keeps the embedded calendar loading state readable in dark mode", () => {
      const calendarResponse = Promise.withResolvers<void>();
      cy.intercept({ method: "GET", pathname: "/api/events/calendar" }, (req) => {
        req.continue(() => calendarResponse.promise);
      });
      signIn("organizer");
      cy.visit("/profile");
      cy.then(() => Cypress.automation("remote:debugger:protocol", {
        command: "Emulation.setEmulatedMedia",
        params: { features: [{ name: "prefers-color-scheme", value: "dark" }] },
      }));
      cy.contains('nav[aria-label="Main navigation"] a', "Feed").click();
      cy.get('[aria-label="Event view"]').contains("button", "Calendar").click();

      cy.contains('main [role="status"]', "Loading events…")
        .should("be.visible")
        .and(($status) => {
          const page = $status[0].closest("main")?.parentElement;
          if (!page) throw new Error("Missing the calendar page");
          const view = page.ownerDocument.defaultView!;
          expect(view.matchMedia("(prefers-color-scheme: dark)").matches).to.equal(true);
          expect(view.getComputedStyle(page).backgroundColor).to.equal("rgb(255, 255, 255)");
          expect(page.getBoundingClientRect().height).to.be.at.least(view.innerHeight);
        });
      cy.then(() => calendarResponse.resolve());
      cy.contains("No campus events scheduled for this period.").should("be.visible");
      cy.get('[aria-label="month calendar"]').should("be.visible");
      cy.get('a[aria-label="Profile and account settings"]').should("be.visible");
      cy.get('nav a[href="/organizer"]').should("be.visible");
    });
  });

  it("returns unauthenticated visitors to Profile after sign-in", () => {
    cy.request({ url: "/profile", followRedirect: false })
      .its("redirectedToUrl")
      .should("include", "/auth/login?returnTo=%2Fprofile");
    cy.request({ url: "/api/profile/avatar", failOnStatusCode: false })
      .its("status")
      .should("eq", 401);
    cy.visit("/calendar");
    cy.contains("a", "Sign in").should("be.visible");
    cy.get('a[aria-label="Profile and account settings"]').should("not.exist");
    cy.get(navbarAvatar).should("not.exist");
  });

  it("opens from the navbar and saves the existing student's settings", () => {
    signIn("student");
    cy.visit("/events");
    cy.get('a[aria-label="Profile and account settings"]').first().click();
    cy.get("#fullName")
      .should("have.value", "Saved Student Name")
      .clear()
      .type("Updated Student");
    cy.get("#studentId").type("00123456");
    cy.get("#faculty").should("have.prop", "value", "Information Technology");
    cy.get("#faculty option[value]:not([value='']):enabled").should(
      "have.length",
      10,
    );
    cy.get("#profile-email").should("have.attr", "readonly");
    cy.get("#profile-email").should(
      "have.value",
      "profile-student@example.test",
    );
    cy.contains("No Google account linked").should("be.visible");
    cy.contains("button", "Connect").should("be.disabled");
    cy.contains("a", "Manage").should("have.attr", "href", "/subscriptions");
    cy.contains("button", "Save changes").click();
    cy.contains('[role="status"]', "Profile saved.").should("be.visible");
    cy.reload();
    cy.get("#fullName").should("have.value", "Updated Student");
    cy.get("#studentId").should("have.value", "00123456");
    cy.get("#faculty").should("have.prop", "value", "Information Technology");
    cy.get("#faculty").select("Faculty of Information Technology");
    cy.contains("button", "Save changes").click();
    cy.contains('[role="status"]', "Profile saved.").should("be.visible");
    cy.get("#faculty").should(
      "have.value",
      "Faculty of Information Technology",
    );
    cy.reload();
    cy.get("#faculty").should(
      "have.value",
      "Faculty of Information Technology",
    );
  });

  it("provisions a verified student", () => {
    signIn("provision");
    cy.visit("/profile");
    cy.get("#fullName").should("have.value", "New Student");
    cy.get("#studentId").should("have.value", "");
    cy.get("#faculty").should("have.value", "").select("Faculty of Chemistry");
    cy.contains("button", "Save changes").click();
    cy.contains('[role="status"]', "Profile saved.").should("be.visible");
    cy.get("#faculty").should("have.value", "Faculty of Chemistry");
  });

  it("shows a student the Forbidden page for privileged dashboards", () => {
    signIn("student");
    cy.visit("/profile");
    cy.contains('[role="tab"]', "My Events").should("exist");
    cy.get("nav")
      .find('a[href="/organizer"], a[href="/admin"]')
      .should("not.exist");
    cy.visit("/organizer", { failOnStatusCode: false });
    cy.contains("h1", "403 Forbidden").should("be.visible");
    cy.contains("a", "Back to events").should("have.attr", "href", "/events");
    cy.request({
      method: "PATCH",
      url: "/api/admin/users/00000000-0000-0000-0000-000000000001/role",
      body: { role: "club_organizer" },
      failOnStatusCode: false,
    }).should(({ status, body }) => {
      expect(status).to.equal(403);
      expect(body.error.code).to.equal("FORBIDDEN");
    });
  });

  it("acknowledges an organizer and keeps Admin restricted", () => {
    signIn("organizer");
    cy.visit("/organizer");
    cy.contains("h1", "Organizer Hub").should("be.visible");
    cy.get('nav a[href="/organizer"]').should(
      "have.attr",
      "aria-current",
      "page",
    );
    cy.get('nav a[href="/admin"]').should("not.exist");
    cy.visit("/admin", { failOnStatusCode: false });
    cy.contains("h1", "403 Forbidden").should("be.visible");
  });

  it("binds a pre-seeded administrator and acknowledges both dashboard permissions", () => {
    signIn("admin");
    cy.visit("/admin");
    cy.contains("h1", "Admin Dashboard").should("be.visible");
    cy.get('nav a[href="/admin"]').should("have.attr", "aria-current", "page");
    cy.get('nav a[href="/organizer"]').should("exist");
    cy.request({
      method: "PATCH",
      url: "/api/admin/users/00000000-0000-0000-0000-000000000001/role",
      body: { role: "student" },
      failOnStatusCode: false,
    })
      .its("status")
      .should("eq", 404);
  });

  it("previews, validates and stores an avatar on mobile", () => {
    cy.viewport(390, 844);
    signIn("student");
    cy.visit("/profile");
    chooseImage(png);
    cy.get('img[alt="Profile avatar"]')
      .should("have.attr", "src")
      .and("match", /^blob:/);
    cy.contains("button", "Save changes").click();
    cy.contains('[role="status"]', "Profile saved.").should("be.visible");
    cy.get(navbarAvatar).should(($image) => {
      const image = $image[0] as HTMLImageElement;
      expect(image.naturalWidth).to.equal(256);
      expect(new URL(image.src).searchParams.get("v")).to.equal("1");
    });
    cy.reload();
    cy.get('img[alt="Profile avatar"]')
      .should("have.attr", "src")
      .and("include", "/api/profile/avatar");
    cy.get('img[alt="Profile avatar"]').should(($image) => {
      expect(($image[0] as HTMLImageElement).naturalWidth).to.equal(256);
    });
    cy.screenshot("profile-mobile", { capture: "fullPage" });
    chooseImage("YW4gaW52YWxpZCBpbWFnZQ==");
    cy.contains("button", "Save changes").click();
    cy.contains("This image could not be opened").should("be.visible");
    cy.get('input[aria-label="Profile avatar"]').selectFile({
      contents: Cypress.Buffer.alloc(750 * 1024 + 1),
      mimeType: "image/png",
      fileName: "too-large.png",
    }, { force: true });
    cy.contains("Choose a JPEG, PNG, or WebP image up to 750 KiB.").should("be.visible");
    cy.contains('nav[aria-label="Main navigation"] a', "Feed").click();
    cy.get('[aria-label="Event view"]').contains("button", "Calendar").click();
    cy.location("pathname").should("eq", "/events");
    cy.location("search").should("include", "view=calendar");
    cy.get(navbarAvatar).should("have.prop", "naturalWidth", 256);
  });

  it("displays the organizer's own connection and avatar state", () => {
    signIn("organizer");
    cy.visit("/profile");
    cy.get("#fullName").should("have.value", "Other Account");
    cy.get("#studentId").should("have.value", "");
    cy.contains("calendar@example.test").should("be.visible");
    cy.contains("Connected").should("be.visible");
    cy.contains("button", "Disconnect").should("be.disabled");
    cy.contains("Signed in as Organizer").should("be.visible");
    cy.contains("a", "Sign out").should("have.attr", "href", "/auth/logout");
    cy.get("body").should("not.contain", "private-calendar-token");
    cy.get(navbarAvatar).should("not.exist");
    cy.request({ url: "/api/profile/avatar", failOnStatusCode: false })
      .its("status")
      .should("eq", 404);
  });

  for (const account of ["unverified", "conflict"]) {
    it("prevents profile access for " + account, () => {
      signIn(account);
      cy.visit("/profile");
      cy.get('[role="alert"]').should("be.visible");
      cy.contains("button", "Save changes").should("not.exist");
    });
  }

  it("redirects suspended accounts through /auth/logout to /account-suspended and blocks APIs", () => {
    signIn("inactive");
    cy.intercept("GET", "/auth/logout*", {
      statusCode: 200,
      body: "logout intercepted",
    }).as("suspendedProfileLogout");
    cy.visit("/profile");
    cy.wait("@suspendedProfileLogout")
      .its("request.url")
      .then((url) => {
        expect(decodeURIComponent(url)).to.include("/account-suspended");
      });
    cy.intercept("GET", "/auth/logout*", {
      statusCode: 200,
      body: "logout intercepted",
    }).as("suspendedEventsLogout");
    cy.visit("/events");
    cy.wait("@suspendedEventsLogout")
      .its("request.url")
      .then((url) => {
        expect(decodeURIComponent(url)).to.include("/account-suspended");
      });
    cy.request({ url: "/auth/profile", failOnStatusCode: false }).should(
      (res) => {
        expect(res.status).to.equal(403);
        expect(res.body.error.code).to.equal("ACCOUNT_SUSPENDED");
      },
    );
    cy.request({ url: "/api/profile/avatar", failOnStatusCode: false })
      .its("status")
      .should("eq", 403);
    cy.visit("/account-suspended");
    cy.get('[role="alert"]').should("be.visible");
    cy.contains("a", "Browse public events").should("have.attr", "href", "/events");
  });
});

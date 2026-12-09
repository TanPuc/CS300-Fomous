const png =
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAD0lEQVQImWNgsO8AIQgFABOyAx0iWncPAAAAAElFTkSuQmCC";
const navbarAvatar = 'a[aria-label="Profile and account settings"] img';

let sessions: Record<string, string> = {};

function signIn(account: string) {
  cy.wrap(null, { log: false }).then(() => {
    const cookie = sessions[account];
    if (!cookie) {
      throw new Error(`Missing session cookie for profile fixture "${account}".`);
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
  it("returns unauthenticated visitors to Profile after sign-in", () => {
    cy.request({ url: "/profile", followRedirect: false })
      .its("redirectedToUrl")
      .should("include", "/auth/login?returnTo=%2Fprofile");
    cy.request({ url: "/api/profile/avatar", failOnStatusCode: false })
      .its("status")
      .should("eq", 401);
    cy.visit("/calendar");
    cy.get('a[aria-label="Profile and account settings"]').should("be.visible");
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
    cy.contains("button", "Manage").should("be.disabled");
    cy.contains("button", "Save changes").click();
    cy.contains('[role="status"]', "Profile saved.").should("be.visible");
    cy.reload();
    cy.get("#fullName").should("have.value", "Updated Student");
    cy.get("#studentId").should("have.value", "00123456");
    cy.get("#faculty").should("have.prop", "value", "Information Technology");
    cy.get("#faculty").select("Faculty of Information Technology");
    cy.contains("button", "Save changes").click();
    cy.contains('[role="status"]', "Profile saved.").should("be.visible");
    cy.get("#faculty").should("have.value", "Faculty of Information Technology");
    cy.reload();
    cy.get("#faculty").should("have.value", "Faculty of Information Technology");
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
    cy.contains('nav[aria-label="Main navigation"] a', "Calendar").click();
    cy.location("pathname").should("eq", "/calendar");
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
    cy.contains("Signed in as Club Organizer").should("be.visible");
    cy.contains("a", "Sign out").should("have.attr", "href", "/auth/logout");
    cy.get("body").should("not.contain", "private-calendar-token");
    cy.get(navbarAvatar).should("not.exist");
    cy.request({ url: "/api/profile/avatar", failOnStatusCode: false })
      .its("status")
      .should("eq", 404);
    cy.screenshot("profile-desktop", { capture: "viewport" });
  });

  for (const account of ["unverified", "conflict", "admin", "inactive"]) {
    it("prevents profile access for " + account, () => {
      signIn(account);
      cy.visit("/profile");
      cy.get('[role="alert"]').should("be.visible");
      cy.contains("button", "Save changes").should("not.exist");
    });
  }
});

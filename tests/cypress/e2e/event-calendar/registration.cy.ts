import { visit, block, preview } from "../../support/calendar";

it("uses the configured registration link and explains closed and missing links", () => {
  visit();
  block("robot-lab").click();
  preview()
    .contains("a", "Register")
    .should("have.attr", "href", "https://example.test/register");
  preview().find('[aria-label="Close preview"]').click();
  block("career-seminar").click();
  preview().contains("button", "Registration closed").should("be.disabled");
  preview().find('[aria-label="Close preview"]').click();
  block("robot-social").click();
  preview().contains("button", "No registration link").should("be.disabled");
});

import { visit, block, preview, tap } from "../../support/calendar";

for (const input of ["hover", "keyboard", "touch"]) {
  it("opens and dismisses the quick preview using " + input, () => {
    if (input === "touch") cy.viewport(390, 844);
    visit(input === "touch" ? "day" : "month");
    if (input === "hover")
      block("robot-lab").trigger("pointerover", {
        eventConstructor: "PointerEvent",
        pointerType: "mouse",
      });
    if (input === "keyboard") block("robot-lab").focus().type("{enter}");
    if (input === "touch")
      block("robot-lab")
        .scrollIntoView()
        .then(($button) => tap($button[0]));
    preview()
      .should("contain", "09:15–10:45")
      .and("contain", "Hall A")
      .and("contain", "Campus Computing")
      .and("contain", "Workshop");
    if (input === "hover") cy.scrollTo("top");
    if (input !== "keyboard")
      cy.screenshot("calendar-" + input, { capture: "viewport" });
    if (input === "keyboard") cy.focused().type("{esc}");
    else preview().find('[aria-label="Close preview"]').click();
    preview().should("not.exist");
    block("robot-lab").should("have.focus");
  });
}

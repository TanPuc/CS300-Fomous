# Authentication surface

## Direction contract

**THESIS:** A clear campus sign-in entrance, not a generic centered login card.

**OWN-WORLD:** Follow the Fomous comp: cool gray story panel, white form panel, compact sans typography, deep campus blue actions, restrained borders.

**STORY:** Students identify themselves, then Auth0 completes login or account creation. Google sign-in and sign-up use the matching Auth0 connection.

**FIRST VIEWPORT:** Desktop uses a balanced split panel with event context on the left and a 400px authentication column on the right. Mobile stacks the story above the form.

**SIGNATURE INTERACTION:** Login and registration collect an identifier in Fomous, pass it to Auth0, and leave password handling on Auth0. Registration uses a branded /register step before hosted signup.

**MOTION:** Only short control-state transitions; no entrance animation or movement that delays sign-in.
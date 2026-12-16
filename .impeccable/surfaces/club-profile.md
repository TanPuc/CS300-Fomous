---
version: 1
slug: "club-profile"
primary_target: "src/app/clubs/[slug]/page.tsx"
related_targets:
  - "src/components/clubs/ClubProfileView.tsx"
---

# Club Profile surface

## Scope

Public verified club profile at `/clubs/[slug]` (UC10). Mode: Operate.

Audience: HCMUS students inspecting an organizing club's identity, links, follower count, and upcoming/live/past campus events.

## Direction contract

THESIS: A dedicated club hub presents the club's verified identity, external channels, follower/member counts, and lifecycle-tabbed event schedule in one scan.

OWN-WORLD: Inherits the Fomous visual system and Figma `74:1408` (`Org View`): `220px` banner, overlapping `112px` circular emblem with `3px solid #fff` border, rounded pill external links, `#003f88` `+ Follow` / `✓ Following` toggle, `2px solid #3b4cca` lifecycle tabs, and 4-column `EventCard` grid.

STORY: Open a club profile from the directory, an event card, or event details, follow/unfollow the club (with confirmation modal), toggle email alerts, and register for upcoming club events or follow event tags inline.

FIRST VIEWPORT: Full-width hero card with banner, club mark, name, category/verified badges, contact links, follow action + follower/member counts, followed immediately by `Upcoming events | Happening Now | Past events` tabs and the event grid.

FORM: Anchored on Figma frame `74:1408` (`Org View`).

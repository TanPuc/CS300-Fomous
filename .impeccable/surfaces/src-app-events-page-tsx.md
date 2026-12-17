---
version: 1
slug: "src-app-events-page-tsx"
primary_target: "src/app/events/page.tsx"
related_targets: []
---

# Events surface

## Scope

Student event discovery at `/events` and a single event detail route. Mode: Operate.

Audience: HCMUS students. Task: scan upcoming campus events, narrow the feed, then open an event for details. Use local placeholder records until the API and database branch is merged. Keep the calendar view deferred.

## Direction contract

THESIS: One scannable HCMUS event feed lets students compare activities and open details directly from the card content.

OWN-WORLD: White content surfaces, cool neutral borders, Be Vietnam Pro type, deep campus blue actions, and a restrained amber DRL accent, matching the Fomous shared components.

STORY: Search or filter the feed, compare dates, formats, clubs, and tags, then open an event detail page and continue to Auth0 registration.

FIRST VIEWPORT: Shared top navigation above a left-aligned event heading and view/sort controls, a compact filter bar, status tabs, then a four-column card grid with pagination below.

FORM: Supplied Figma Event Grid frame 66:3530 and Shared Components frame 66:3112 are the pinned comp. The detail route follows Event Details frame 74:249. seed: none (pinned) — implement the Figma shared components and event grid; defer the calendar view.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

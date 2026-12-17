---
version: 1
slug: "organizer-events"
primary_target: "src/app/organizer/page.tsx"
related_targets:
  - "src/app/organizer/events/new/page.tsx"
  - "src/app/organizer/events/[id]/page.tsx"
  - "src/app/admin/page.tsx"
---

# Organizer & Moderation Event Management Surface

## Scope

Club Organizer event management hub (`/organizer`), create event flow (`/organizer/events/new`), event management/edit/recap/cancel/delete flow (`/organizer/events/[id]`), and Platform Admin event moderation (`/admin?tab=events`) implementing UC14–UC16. Mode: Operate.

Audience: HCMUS club organizers and platform administrators managing event announcements, schedules, HCMUS Decision 1028/QĐ-KHTN ĐRL classifications, uploaded media/recap materials, and registrants.

## Direction contract

THESIS: Structured, validation-first event authoring with live feed preview, optimistic concurrency safety, and unambiguous cancel-vs-delete safeguards keeps campus announcements trustworthy without forcing organizers out of their workflow.

OWN-WORLD: Inherits the Fomous visual system — `#fafafa` canvas, `#ffffff` 1px `#d8dce2`-bordered cards, `#003f88` primary campus blue, `#b45309` ĐRL amber accent, `#b42318` destructive red, `Be Vietnam Pro` typography, tabular numeric metrics, and crisp inline SVG icons.

STORY: Create or edit an event with real-time date/URL/banner validation and an expandable 5-section Decision 1028 ĐRL picker, preview the student feed card live, guard unsaved edits against accidental exit, resolve concurrent edits cleanly, upload media/recaps, export registrants, and safely cancel or delete announcements.

FIRST VIEWPORT: TopNavbar above the page heading, club/status filters, Admin moderation notices (when present), and primary `+ Create event` CTA over a scannable event table (or sticky 2-column form + live feed preview on `/organizer/events/new`).

FORM: Anchored on the `Create event`, `Event manage + Recap manager + Delete/Cancel dialog`, and `Event moderation` Figma renders in `docs/Artifacts/PER USE-CASE UI PROTOTYPING.docx`.

FINISH: unreviewed and undocumented is unfinished; this build ends with verification of unit/DB tests, TypeScript, lint, production build, and walkthrough documentation.

---
version: 1
slug: "club-management"
primary_target: "src/app/admin/page.tsx"
related_targets:
  - "src/app/organizer/page.tsx"
  - "src/app/organizer/clubs/[id]/page.tsx"
  - "src/components/shared/TopNavbar.tsx"
---

# Club Governance, Roster & Notification Surface

## Scope

Admin Club Creation, Approval, Suspension & Reactivation (`/admin?tab=clubs`), unified Admin Governance Audit Logs (`/admin?tab=audit-log`), UC16 Admin Event Removal email feedback (`/admin?tab=events`), Organizer Club Hub (`/organizer?section=clubs`), Organizer Club Roster, Notification Composer & Profile (`/organizer/clubs/[id]`), and the live `TopNavbar` notification bell. Mode: Operate.

Audience: HCMUS Platform Administrators, Club Organizers, and Student club members/followers.

## Direction contract

THESIS: Structured club verification, clear suspension guardrails, and unified roster-to-notification workflows let admins and club organizers govern organizations and communicate with students without leaving Fomous's core workspace.

OWN-WORLD: Inherits the Fomous visual system — `#fafafa` canvas, `#ffffff` 1px `#d8dce2`-bordered cards, `#003f88` primary campus blue, `#00534d` verified teal, `#b45309` pending/ĐRL amber, `#b42318` destructive red, `Be Vietnam Pro` typography, tabular numeric counts, and responsive table-to-card layouts.

STORY: Admins create clubs, review pending proposals with one-click approval or reasoned rejection/suspension, and see immediate UC16 organizer email delivery confirmations; organizers propose clubs, maintain student member rosters with CSV export, and dispatch targeted club/event alerts.

FIRST VIEWPORT: Tabbed navigation directly under the page heading with status summary filters, primary action CTA, and scannable tables/cards.

FINISH: Verified against `tsc --noEmit`, `pnpm lint`, `pnpm build`, Vitest unit tests, and PostgreSQL schema/trigger tests.

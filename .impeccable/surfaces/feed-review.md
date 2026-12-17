---
version: 1
slug: "feed-review"
primary_target: "src/app/admin/feed-review/[id]/page.tsx"
related_targets:
  - "src/app/admin/page.tsx"
  - "src/components/admin/AdminFeedReviewQueue.tsx"
  - "src/components/admin/FeedReviewWorkbench.tsx"
  - "src/components/events/EventDetailPreview.tsx"
---

# School Feed Extractor & Admin Event Review Surface

## Scope

Admin Feed Review queue, pipeline run trigger, daily fetch checkpoint scheduler, fetch error diagnostics (`/admin?tab=feed-review`), and full-width split-screen Extract Event Review Workbench (`/admin/feed-review/[id]`). Mode: Operate.

Audience: HCMUS Platform Administrators reviewing announcements automatically retrieved and LLM-extracted from school portals (`fbb.hcmus.edu.vn`, `hcmus.edu.vn`) before approving them into Fomous.

## Direction contract

THESIS: Side-by-side truth verification — scraped raw post metadata, poster gallery, and outbound links on the left paired with live student-facing Detail/Compact previews and inline editing on the right — keeps campus feed curation fast, accurate, and auditable.

OWN-WORLD: Inherits the Fomous visual system — `#fafafa` canvas, `#ffffff` 1px `#d8dce2`-bordered panels, `#f6f8fa` secondary neutral surface, `#003f88` primary campus blue, `#00534d` ready/verified teal, `#b45309` pending/warning/ĐRL amber, `#b42318` destructive red, `Be Vietnam Pro` typography, and `tabular-nums`.

STORY: Trigger or import a crawl run, triage pending and needs-attention candidates in the queue, open the split-screen workbench to inspect posters in a native `<dialog>` lightbox, transfer banners/links in one click, compare Detail vs. Compact event previews, edit dates/tags/ĐRL/club attribution inline, and Approve & Publish, Approve as Draft, or Disapprove with auto-advance.

FINISH: Verified against `pnpm db:migrate`, `pnpm db:test`, `pnpm test:unit`, `npx tsc --noEmit`, `pnpm lint`, `pnpm build`, and `pipeline` tests.

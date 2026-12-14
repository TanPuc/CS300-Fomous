---
version: 1
slug: "subscriptions"
primary_target: "src/app/subscriptions/page.tsx"
related_targets:
  - "src/components/subscriptions/SubscriptionsView.tsx"
  - "src/components/subscriptions/UnsubscribeConfirmModal.tsx"
  - "src/components/subscriptions/FollowableTagChip.tsx"
---

# Subscriptions & notifications surface

## Scope

Club & Tag Subscriptions directory at `/subscriptions` (UC10 & UC11). Mode: Operate.

Audience: HCMUS students (and guests previewing campus clubs and taxonomy tags before signing in).

## Direction contract

THESIS: A scannable two-tab directory (`Clubs` and `Event Tags`) paired with a live subscription summary sidebar lets students subscribe to clubs, confirm unsubscriptions safely, follow tags, and manage per-item email alerts without friction.

OWN-WORLD: White `#fff` cards with `1px solid #d8dce2` borders (`12px` radius), `Be Vietnam Pro` typography, `#003f88` primary actions, `#3b4cca` active tab indicator, `#b45309` DRL badge/switch accent, `#0f766e` success toasts, and `#b42318` destructive confirmations matching Figma `74:1558` and `66:3112`.

STORY: Search or filter verified clubs by category and subscription state, subscribe or confirm unsubscription via modal, switch to Event Tags to toggle tag follows with instant feedback, and manage email alert switches per item.

FIRST VIEWPORT: Shared `TopNavbar`, `Subscriptions & notifications` header with live club/tag counts, 2-column layout with `Clubs | Event Tags` tablist + filter card + directory list on the left and subscription summary sidebar on the right.

FORM: Anchored on Figma frame `74:1558` (`Subscription`) and `66:3112` (`A. Shared Components`); filter toolbar, unsubscribe confirmation modal, per-item email alerts switches, and inline `+` / `✓` tag chips authored in Operate mode.

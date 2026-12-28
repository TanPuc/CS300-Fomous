import type { KeyboardEvent } from "react";

export function handleTabListKeyDown(event: KeyboardEvent<HTMLElement>) {
  if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;

  const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>(
    ':scope > button[role="tab"]:not(:disabled)',
  )];
  const current = tabs.findIndex((tab) => tab === event.target);
  if (current < 0) return;

  const next = event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 :
    (current + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
  event.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}

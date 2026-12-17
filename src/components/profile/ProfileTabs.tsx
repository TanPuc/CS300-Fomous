"use client";

import type { ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import styles from "./Profile.module.css";

type ProfileTab = "settings" | "my-events";

type ProfileTabsProps = {
  initialTab?: ProfileTab;
  settingsPanel: ReactNode;
  myEventsPanel: ReactNode;
};

export default function ProfileTabs({
  initialTab = "settings",
  settingsPanel,
  myEventsPanel,
}: ProfileTabsProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawTab = searchParams.get("tab");
  const activeTab: ProfileTab =
    rawTab === "my-events"
      ? "my-events"
      : rawTab === "settings"
        ? "settings"
        : initialTab;

  function selectTab(nextTab: ProfileTab) {
    const params = new URLSearchParams(searchParams.toString());
    if (nextTab === "my-events") {
      params.set("tab", "my-events");
    } else {
      params.delete("tab");
    }
    const qs = params.toString();
    router.replace(qs ? `/profile?${qs}` : "/profile", { scroll: false });
  }

  return (
    <div className={styles.tabsShell}>
      <div className={styles.tabs} role="tablist" aria-label="Profile sections">
        <button
          id="profile-tab-settings"
          type="button"
          role="tab"
          aria-selected={activeTab === "settings"}
          aria-controls="profile-panel-settings"
          className={
            activeTab === "settings" ? styles.tabActive : styles.tabButton
          }
          onClick={() => selectTab("settings")}
        >
          Account Settings
        </button>
        <button
          id="profile-tab-my-events"
          type="button"
          role="tab"
          aria-selected={activeTab === "my-events"}
          aria-controls="profile-panel-my-events"
          className={
            activeTab === "my-events" ? styles.tabActive : styles.tabButton
          }
          onClick={() => selectTab("my-events")}
        >
          My Events
        </button>
      </div>

      {activeTab === "my-events" ? (
        <div
          id="profile-panel-my-events"
          role="tabpanel"
          aria-labelledby="profile-tab-my-events"
          className={styles.tabPanel}
        >
          {myEventsPanel}
        </div>
      ) : (
        <div
          id="profile-panel-settings"
          role="tabpanel"
          aria-labelledby="profile-tab-settings"
          className={styles.settingsStack}
        >
          {settingsPanel}
        </div>
      )}
    </div>
  );
}

"use client";

import type { SubscriptionToastState } from "@/hooks/useTagSubscriptions";
import { CloseIcon } from "./Icons";
import styles from "./SubscriptionToast.module.css";

interface SubscriptionToastProps {
  toast: SubscriptionToastState | null;
  onDismiss: () => void;
}

export function SubscriptionToast({
  toast,
  onDismiss,
}: SubscriptionToastProps) {
  if (!toast) return null;

  return (
    <div
      key={toast.id}
      className={[
        styles.toast,
        toast.tone === "error" ? styles.error : styles.success,
      ].join(" ")}
      role={toast.tone === "error" ? "alert" : "status"}
      aria-live="polite"
    >
      <span className={styles.prefix}>
        {toast.tone === "error" ? "Error" : "Done"}
      </span>
      <span className={styles.message}>{toast.message}</span>
      <button
        type="button"
        className={styles.close}
        onClick={onDismiss}
        aria-label="Dismiss notification"
      >
        <CloseIcon size={14} />
      </button>
    </div>
  );
}

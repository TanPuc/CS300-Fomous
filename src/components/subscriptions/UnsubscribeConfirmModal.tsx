"use client";

import { useId } from "react";
import Modal from "../shared/Modal";
import styles from "./UnsubscribeConfirmModal.module.css";

interface UnsubscribeConfirmModalProps {
  isOpen: boolean;
  clubName: string;
  isSubmitting?: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function UnsubscribeConfirmModal({
  isOpen,
  clubName,
  isSubmitting = false,
  error,
  onClose,
  onConfirm,
}: UnsubscribeConfirmModalProps) {
  const titleId = useId();
  const descId = useId();
  if (!isOpen) return null;

  return (
    <Modal
      className={styles.dialog}
      onDismiss={onClose}
      busy={isSubmitting}
      aria-labelledby={titleId}
      aria-describedby={descId}
    >
      <h2 id={titleId} className={styles.title}>
        Unfollow {clubName}?
      </h2>
      <p id={descId} className={styles.body}>
        You will stop receiving event alerts and digest summaries from{" "}
        <strong>{clubName}</strong>. You can follow again at any time.
      </p>
      {error && <p role="alert" className="mt-3 text-sm text-red-800">{error}</p>}

      <div className={styles.actions}>
        <button
          data-initial-focus
          type="button"
          className={styles.cancelButton}
          onClick={onClose}
          disabled={isSubmitting}
        >
          Keep following
        </button>
        <button
          type="button"
          className={styles.confirmButton}
          onClick={onConfirm}
          disabled={isSubmitting}
        >
          {isSubmitting ? "Unfollowing..." : "Unfollow"}
        </button>
      </div>
    </Modal>
  );
}

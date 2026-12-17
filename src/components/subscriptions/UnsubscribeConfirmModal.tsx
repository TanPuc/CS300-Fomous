"use client";

import { useEffect, useId, useRef } from "react";
import styles from "./UnsubscribeConfirmModal.module.css";

interface UnsubscribeConfirmModalProps {
  isOpen: boolean;
  clubName: string;
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function UnsubscribeConfirmModal({
  isOpen,
  clubName,
  isSubmitting = false,
  onClose,
  onConfirm,
}: UnsubscribeConfirmModalProps) {
  const titleId = useId();
  const descId = useId();
  const cancelButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    cancelButtonRef.current?.focus();

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !isSubmitting) {
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, isSubmitting, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className={styles.backdrop}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !isSubmitting) {
          onClose();
        }
      }}
    >
      <div
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        <h2 id={titleId} className={styles.title}>
          Unsubscribe from {clubName}?
        </h2>
        <p id={descId} className={styles.body}>
          You will stop receiving event alerts and digest summaries from{" "}
          <strong>{clubName}</strong>. You can subscribe again at any time.
        </p>

        <div className={styles.actions}>
          <button
            ref={cancelButtonRef}
            type="button"
            className={styles.cancelButton}
            onClick={onClose}
            disabled={isSubmitting}
          >
            Keep subscription
          </button>
          <button
            type="button"
            className={styles.confirmButton}
            onClick={onConfirm}
            disabled={isSubmitting}
          >
            {isSubmitting ? "Unsubscribing..." : "Unsubscribe"}
          </button>
        </div>
      </div>
    </div>
  );
}

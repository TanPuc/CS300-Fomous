"use client";

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef } from "react";
import styles from "./Modal.module.css";

type ModalProps = Omit<ComponentPropsWithoutRef<"dialog">, "onClose" | "open"> & {
  onDismiss: () => void;
  busy?: boolean;
};

export default function Modal({ children, onDismiss, busy, className, onKeyDown, ...props }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    dialog.querySelector<HTMLElement>("[data-initial-focus]:not(:disabled)")?.focus({ preventScroll: true });
    return () => dialog.close();
  }, []);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (busy || !dialog?.open) return;
    const active = document.activeElement;
    if (active === dialog || !dialog.contains(active) || active?.matches(":disabled")) {
      const target = dialog.querySelector<HTMLElement>(
        "[data-initial-focus]:not(:disabled)",
      ) ?? dialog.querySelector<HTMLElement>("button:not(:disabled), a[href]");
      target?.focus({ preventScroll: true });
    }
  });

  return (
    <dialog
      {...props}
      ref={ref}
      className={`${styles.modal}${className ? ` ${className}` : ""}`}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          if (!busy) onDismiss();
          return;
        }
        onKeyDown?.(event);
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onDismiss();
      }}
      onClick={(event) => {
        if (busy || event.target !== event.currentTarget) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom
        ) onDismiss();
      }}
    >
      {children}
    </dialog>
  );
}

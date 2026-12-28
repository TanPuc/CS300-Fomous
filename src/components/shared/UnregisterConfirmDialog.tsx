'use client';

import { useId } from 'react';
import Modal from './Modal';

interface UnregisterConfirmDialogProps {
  isOpen: boolean;
  eventTitle: string;
  isSyncedToCalendar: boolean;
  isSubmitting?: boolean;
  error?: string;
  onClose: () => void;
  onConfirm: () => void;
}

export function UnregisterConfirmDialog({
  isOpen,
  eventTitle,
  isSyncedToCalendar,
  isSubmitting = false,
  error,
  onClose,
  onConfirm,
}: UnregisterConfirmDialogProps) {
  const titleId = useId();
  const descriptionId = useId();

  if (!isOpen) return null;

  return (
    <Modal
      onDismiss={onClose}
      busy={isSubmitting}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      style={{ padding: 24 }}
    >
      <h2 id={titleId} className="text-xl font-bold text-slate-900">Unregister from event?</h2>
      <p id={descriptionId} className="mt-3 text-sm text-slate-700">
        You&apos;re about to unregister from <span className="font-semibold">{eventTitle}</span>.
      </p>
      <p className="mt-2 text-sm text-slate-500">
        {isSyncedToCalendar
          ? 'This will remove your registration in Fomous. The Google Calendar event may remain in your calendar.'
          : 'This will remove your registration in Fomous.'}
      </p>

      {error && <p role="alert" className="mt-4 text-sm text-red-800">{error}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-2.5">
        <button
          type="button"
          data-initial-focus
          onClick={onClose}
          disabled={isSubmitting}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
        >
          Keep registration
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={isSubmitting}
          className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
        >
          {isSubmitting ? 'Unregistering...' : 'Unregister'}
        </button>
      </div>
    </Modal>
  );
}

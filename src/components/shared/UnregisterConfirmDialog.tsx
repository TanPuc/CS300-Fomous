'use client';

import React, { useEffect } from 'react';

interface UnregisterConfirmDialogProps {
  isOpen: boolean;
  eventTitle: string;
  isSyncedToCalendar: boolean;
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: () => void;
}

export function UnregisterConfirmDialog({
  isOpen,
  eventTitle,
  isSyncedToCalendar,
  isSubmitting = false,
  onClose,
  onConfirm,
}: UnregisterConfirmDialogProps) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">Unregister from event?</h2>
        <p className="mt-3 text-sm text-slate-700">
          You&apos;re about to unregister from <span className="font-semibold">{eventTitle}</span>.
        </p>
        <p className="mt-2 text-sm text-slate-500">
          {isSyncedToCalendar
            ? 'This will remove your registration in Fomous. The Google Calendar event may remain in your calendar.'
            : 'This will remove your registration in Fomous.'}
        </p>

        <div className="mt-6 flex justify-end gap-2.5">
          <button
            type="button"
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
      </div>
    </div>
  );
}

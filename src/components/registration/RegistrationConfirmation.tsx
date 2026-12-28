'use client';

import React from 'react';
import { EventDetails } from '@/types/registration';

interface RegistrationConfirmationProps {
  event: EventDetails;
  isSubmitting?: boolean;
  hasGoogleCalendarLinked?: boolean;
  onCancel: () => void;
  onRegisterWithSync: () => void;
  onRegisterWithoutSync: () => void;
}

export function RegistrationConfirmation({
  event,
  isSubmitting = false,
  hasGoogleCalendarLinked = false,
  onCancel,
  onRegisterWithSync,
  onRegisterWithoutSync,
}: RegistrationConfirmationProps) {
  const canSync = Boolean(event.startIso && event.endIso);
  return (
    <div className="p-6">
      <h2 className="text-xl font-bold text-slate-900">
        Confirm your registration
      </h2>

      {/* Event Metadata Rows */}
      <div className="mt-5 space-y-3.5 text-sm">
        <div className="flex items-start justify-between gap-4">
          <span className="text-slate-500">Event</span>
          <span className="text-right font-semibold text-slate-900">
            {event.title}
          </span>
        </div>

        <div className="flex items-start justify-between gap-4">
          <span className="text-slate-500">When</span>
          <span className="text-right font-semibold text-slate-900">
            {event.dateDisplay} · {event.timeDisplay}
          </span>
        </div>

        <div className="flex items-start justify-between gap-4">
          <span className="text-slate-500">Where</span>
          <span className="text-right font-semibold text-slate-900">
            {event.location}
          </span>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500">Tags</span>
          <div className="flex flex-wrap justify-end gap-1.5">
            {event.tags.map((tag) => (
              <span
                key={tag.label}
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  tag.variant === 'highlight'
                    ? 'bg-amber-800 text-white'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {tag.label}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Conditional Schedule Conflict Warning */}
      {event.conflict && (
        <div className="mt-5 rounded-xl border border-red-300 bg-red-50/70 p-3.5 text-xs leading-relaxed text-red-800">
          <p className="font-bold">Schedule conflict</p>
          <p className="mt-0.5">
            Overlaps with &ldquo;{event.conflict.eventName}&rdquo; (
            {event.conflict.timeRange}). You can still register.
          </p>
        </div>
      )}

      {/* Actions */}
      <div className="mt-6 flex flex-wrap items-center justify-end gap-2.5">
        <button
          type="button"
          data-initial-focus
          onClick={onCancel}
          disabled={isSubmitting}
          className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50"
        >
          Cancel
        </button>

        {canSync && (
          <button
            type="button"
            onClick={onRegisterWithSync}
            disabled={isSubmitting}
            className="rounded-lg bg-[var(--fomous-blue)] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[var(--fomous-blue-hover)] disabled:opacity-50"
          >
            {isSubmitting
              ? 'Processing...'
              : hasGoogleCalendarLinked
                ? 'Register & add to Google Calendar'
                : 'Register & sync to Google Calendar'}
          </button>
        )}

        <button
          type="button"
          onClick={onRegisterWithoutSync}
          disabled={isSubmitting}
          className={canSync
            ? "rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-[var(--fomous-blue)] hover:bg-slate-50 disabled:opacity-50"
            : "rounded-lg bg-[var(--fomous-blue)] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[var(--fomous-blue-hover)] disabled:opacity-50"}
        >
          {isSubmitting ? "Registering…" : canSync ? "Register without sync" : "Register"}
        </button>
      </div>
    </div>
  );
}

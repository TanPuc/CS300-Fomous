'use client';

import React from 'react';
import Link from 'next/link';
import { MyEventItem } from '@/types/my-events';

interface MyEventCardProps {
  event: MyEventItem;
  onUnregisterClick: (event: MyEventItem) => void;
  onSyncClick: (event: MyEventItem) => void;
}

export function MyEventCard({
  event,
  onUnregisterClick,
  onSyncClick,
}: MyEventCardProps) {
  const isSyncFailed = event.syncState === 'FAILED';

  return (
    <div className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 transition hover:border-slate-300 sm:flex-row sm:items-center">
      {/* Left: Banner + Event Details */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        {/* Banner Placeholder / Image */}
        <Link
          href={`/events/${event.slug}`}
          className="flex h-24 w-full shrink-0 items-center justify-center overflow-hidden rounded-lg bg-slate-300 text-xs font-medium text-slate-600 sm:w-36"
        >
          {event.bannerUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={event.bannerUrl}
              alt={event.title}
              className="h-full w-full object-cover"
            />
          ) : (
            'Banner'
          )}
        </Link>

        {/* Info Stack */}
        <div className="space-y-1.5">
          {/* Status Pills */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md bg-indigo-100 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-800">
              {event.statusBadge}
            </span>

            {event.syncState === 'SYNCED' && (
              <span className="rounded-md bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800">
                Synced to Google Calendar
              </span>
            )}

            {isSyncFailed && (
              <span className="rounded-md bg-red-100 px-2.5 py-0.5 text-[11px] font-semibold text-red-700">
                Sync failed
              </span>
            )}
          </div>

          {/* Title */}
          <h3 className="text-base font-bold text-slate-900">
            <Link href={`/events/${event.slug}`} className="hover:underline">
              {event.title}
            </Link>
          </h3>

          {/* Date · Time · Location */}
          <p className="text-xs text-slate-500">
            {event.dateDisplay} · {event.timeDisplay} · {event.location}
          </p>

          {/* Tags & Organizer */}
          <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-xs">
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
              {event.categoryTag}
            </span>

            {event.isDrl && (
              <span className="rounded-full bg-amber-800 px-2.5 py-0.5 font-semibold text-white">
                DRL
              </span>
            )}

            {event.extraTag && (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-600">
                {event.extraTag}
              </span>
            )}

            <span className="pl-1 text-slate-500">· {event.organizerName}</span>
          </div>
        </div>
      </div>

      {/* Right: Action Buttons */}
      <div className="flex shrink-0 flex-row gap-2 sm:w-44 sm:flex-col">
        <button
          type="button"
          onClick={() => onUnregisterClick(event)}
          className="flex-1 rounded-lg border border-[#b42318] bg-[#b42318] px-4 py-2 text-xs font-semibold text-white transition hover:border-[#911c13] hover:bg-[#911c13] sm:w-full"
        >
          Unregister
        </button>

        {isSyncFailed ? (
          <button
            type="button"
            onClick={() => onSyncClick(event)}
            className="flex-1 rounded-lg bg-[#003f88] px-4 py-2 text-xs font-semibold text-white transition hover:bg-[#00316b] sm:w-full"
          >
            Retry sync
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSyncClick(event)}
            className="flex-1 rounded-lg border border-[#003f88] bg-[#003f88] px-4 py-2 text-xs font-semibold text-white transition hover:border-[#00316b] hover:bg-[#00316b] sm:w-full"
          >
            Re-sync to Calendar
          </button>
        )}
      </div>
    </div>
  );
}

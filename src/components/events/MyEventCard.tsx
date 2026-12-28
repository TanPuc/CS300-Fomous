'use client';

import Link from 'next/link';
import type { MyEventItem } from '@/types/my-events';
import { StatusBadge } from '../shared/StatusBadge';
import { TagChip } from '../shared/TagChip';

interface MyEventCardProps {
  event: MyEventItem;
  canManage: boolean;
  hasGoogleCalendarLinked: boolean;
  isSyncing: boolean;
  isSyncBusy: boolean;
  onUnregisterClick: () => void;
  onSyncClick: () => void;
}

const statusTones = {
  Upcoming: 'upcoming',
  'Happening now': 'happening',
  Past: 'past',
  Cancelled: 'cancelled',
  Unavailable: 'draft',
} as const;

export function MyEventCard({
  event,
  canManage,
  hasGoogleCalendarLinked,
  isSyncing,
  isSyncBusy,
  onUnregisterClick,
  onSyncClick,
}: MyEventCardProps) {
  const eventPath = '/events/' + event.slug;
  const calendarParams = new URLSearchParams({ eventId: event.id, returnTo: eventPath });
  const showSync = canManage && event.canSync && event.syncState !== 'SYNCED';
  const tone = statusTones[event.statusBadge as keyof typeof statusTones];

  return (
    <article className="flex flex-col justify-between gap-4 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-start">
      <div className="flex min-w-0 flex-col gap-4 sm:flex-row sm:items-center">
        {event.bannerUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={event.bannerUrl} alt="" loading="lazy" className="h-24 w-full shrink-0 rounded-lg object-cover sm:w-36" />
        )}
        <div className="min-w-0 space-y-2 wrap-anywhere">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={tone}>{event.statusBadge}</StatusBadge>
            {event.syncState === 'SYNCED' && <TagChip>Synced to Google Calendar</TagChip>}
            {event.syncState === 'FAILED' && <StatusBadge tone="cancelled">Sync failed</StatusBadge>}
          </div>
          <h2 className="text-base font-bold text-slate-900">
            {event.statusBadge === 'Unavailable' ? event.title : (
              <Link href={eventPath} className="hover:underline">{event.title}</Link>
            )}
          </h2>
          <p className="text-sm text-slate-600">
            {event.dateDisplay} · {event.timeDisplay} · {event.location}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <TagChip>{event.categoryTag}</TagChip>
            {event.isDrl && <TagChip tone="drl">DRL</TagChip>}
            <span>{event.organizerName}</span>
          </div>
        </div>
      </div>

      {canManage && (
        <div className="flex shrink-0 flex-wrap items-center gap-2 sm:flex-col sm:items-end">
          {showSync && (hasGoogleCalendarLinked ? (
            <button
              type="button"
              onClick={onSyncClick}
              disabled={isSyncBusy}
              className="min-h-10 rounded-lg bg-[var(--fomous-blue)] px-3 py-2 text-sm font-semibold text-white hover:bg-[var(--fomous-blue-hover)] disabled:opacity-50"
            >
              {isSyncing ? 'Syncing…' : event.syncState === 'FAILED' ? 'Retry sync' : 'Add to Google Calendar'}
            </button>
          ) : (
            <a
              href={'/api/auth/google-calendar/connect?' + calendarParams}
              className="inline-flex min-h-10 items-center rounded-lg bg-[var(--fomous-blue)] px-3 py-2 text-sm font-semibold text-white hover:bg-[var(--fomous-blue-hover)]"
            >
              Connect Google Calendar
            </a>
          ))}
          <button
            type="button"
            onClick={onUnregisterClick}
            disabled={isSyncing}
            className="min-h-10 rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50"
          >
            Unregister
          </button>
        </div>
      )}
    </article>
  );
}

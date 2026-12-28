'use client';

import Link from 'next/link';
import { useState } from 'react';
import type { EventTab, MyEventItem } from '@/types/my-events';
import { MyEventCard } from './MyEventCard';
import { UnregisterConfirmDialog } from '@/components/shared/UnregisterConfirmDialog';

interface MyEventsViewProps {
  initialRegistered: MyEventItem[];
  initialPast: MyEventItem[];
  hasGoogleCalendarLinked: boolean;
}

export function MyEventsView({
  initialRegistered,
  initialPast,
  hasGoogleCalendarLinked,
}: MyEventsViewProps) {
  const [activeTab, setActiveTab] = useState<EventTab>('registered');
  const [registeredEvents, setRegisteredEvents] = useState(initialRegistered);
  const [eventToUnregister, setEventToUnregister] = useState<MyEventItem | null>(null);
  const [isUnregistering, setIsUnregistering] = useState(false);
  const [unregisterError, setUnregisterError] = useState('');
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const visibleEvents = activeTab === 'registered' ? registeredEvents : initialPast;
  const registeredDrlEvents = registeredEvents.filter(
    (event) => event.isDrl && event.statusBadge !== 'Cancelled' && event.statusBadge !== 'Unavailable',
  ).length;

  async function handleConfirmUnregister() {
    if (!eventToUnregister || isUnregistering) return;
    setIsUnregistering(true);
    setUnregisterError('');
    try {
      const response = await fetch(
        '/api/events/register?eventId=' + encodeURIComponent(eventToUnregister.id),
        { method: 'DELETE' },
      );
      if (!response.ok) throw new Error('Unregister request failed');
      setRegisteredEvents((previous) => previous.filter((event) => event.id !== eventToUnregister.id));
      setEventToUnregister(null);
    } catch {
      setUnregisterError('We couldn’t confirm the cancellation. Try again.');
    } finally {
      setIsUnregistering(false);
    }
  }

  async function handleSync(event: MyEventItem) {
    if (syncingId) return;
    setSyncingId(event.id);
    let syncState: MyEventItem['syncState'] = 'FAILED';
    try {
      const response = await fetch('/api/events/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventId: event.id, syncCalendar: true, reminder: '1_hour' }),
      });
      const data = (await response.json()) as { syncStatus?: string };
      if (response.ok && data.syncStatus === 'SYNCED') syncState = 'SYNCED';
    } catch {
      // A failed request can be retried from the event card.
    } finally {
      setRegisteredEvents((previous) => previous.map((item) =>
        item.id === event.id ? { ...item, syncState } : item,
      ));
      setSyncingId(null);
    }
  }

  return (
    <div className="space-y-5">
      {registeredDrlEvents > 0 && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
          <strong>{registeredDrlEvents}</strong>{' '}
          {registeredDrlEvents === 1 ? 'registration' : 'registrations'} for DRL-eligible events
        </p>
      )}

      <nav className="flex gap-6 border-b border-slate-200" aria-label="My Events tabs">
        {([
          ['registered', 'Registered'],
          ['past', 'Past'],
        ] as const).map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            aria-pressed={activeTab === tab}
            onClick={() => setActiveTab(tab)}
            className={activeTab === tab
              ? 'min-h-11 border-b-2 border-[var(--fomous-blue)] text-sm font-semibold text-slate-900'
              : 'min-h-11 border-b-2 border-transparent text-sm font-semibold text-slate-600 hover:text-slate-900'}
          >
            {label}
          </button>
        ))}
      </nav>

      {visibleEvents.length > 0 ? (
        <div className="space-y-3.5">
          {visibleEvents.map((event) => (
            <MyEventCard
              key={event.id}
              event={event}
              canManage={activeTab === 'registered'}
              hasGoogleCalendarLinked={hasGoogleCalendarLinked}
              isSyncing={syncingId === event.id}
              isSyncBusy={Boolean(syncingId)}
              onUnregisterClick={() => {
                setUnregisterError('');
                setEventToUnregister(event);
              }}
              onSyncClick={() => void handleSync(event)}
            />
          ))}
        </div>
      ) : (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-6">
          <h2 className="font-bold">{activeTab === 'registered' ? 'No current registrations' : 'No past events'}</h2>
          <p className="text-sm text-slate-600">
            {activeTab === 'registered'
              ? 'Events you register for will appear here.'
              : 'Your registrations will appear here after the events end.'}
          </p>
          {activeTab === 'registered' && (
            <Link href="/events" className="inline-flex min-h-11 items-center text-sm font-bold text-[var(--fomous-blue)] hover:underline">
              Browse events
            </Link>
          )}
        </section>
      )}

      <UnregisterConfirmDialog
        isOpen={Boolean(eventToUnregister)}
        eventTitle={eventToUnregister?.title ?? ''}
        isSyncedToCalendar={eventToUnregister?.syncState === 'SYNCED'}
        isSubmitting={isUnregistering}
        error={unregisterError}
        onClose={() => setEventToUnregister(null)}
        onConfirm={handleConfirmUnregister}
      />
    </div>
  );
}

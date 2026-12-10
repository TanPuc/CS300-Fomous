'use client';

import React, { useState } from 'react';
import { DrlSummary, EventTab, MyEventItem } from '@/types/my-events';
import { MyEventCard } from './MyEventCard';
import { UnregisterConfirmDialog } from '@/components/shared/UnregisterConfirmDialog';

interface MyEventsViewProps {
  initialRegistered: MyEventItem[];
  initialPast: MyEventItem[];
  initialSaved: MyEventItem[];
  drlSummary: DrlSummary;
  searchQuery?: string;
}

export function MyEventsView({
  initialRegistered,
  initialPast,
  initialSaved,
  drlSummary,
  searchQuery = '',
}: MyEventsViewProps) {
  const [activeTab, setActiveTab] = useState<EventTab>('registered');
  const [registeredEvents, setRegisteredEvents] =
    useState<MyEventItem[]>(initialRegistered);
  const [pastEvents] = useState<MyEventItem[]>(initialPast);
  const [savedEvents] = useState<MyEventItem[]>(initialSaved);

  // Dialog & Sync state
  const [eventToUnregister, setEventToUnregister] =
    useState<MyEventItem | null>(null);
  const [isUnregistering, setIsUnregistering] = useState(false);

  const currentList =
    activeTab === 'registered'
      ? registeredEvents
      : activeTab === 'past'
      ? pastEvents
      : savedEvents;

  const filteredEvents = currentList.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      item.title.toLowerCase().includes(q) ||
      item.organizerName.toLowerCase().includes(q) ||
      item.categoryTag.toLowerCase().includes(q)
    );
  });

  const handleConfirmUnregister = async () => {
    if (!eventToUnregister) return;
    setIsUnregistering(true);
    try {
      const res = await fetch(
        `/api/events/register?eventId=${eventToUnregister.id}`,
        { method: 'DELETE' }
      );
      if (res.ok) {
        setRegisteredEvents((prev) =>
          prev.filter((e) => e.id !== eventToUnregister.id)
        );
        setEventToUnregister(null);
      }
    } finally {
      setIsUnregistering(false);
    }
  };

  const handleReSyncCalendar = async (event: MyEventItem) => {
    try {
      const res = await fetch('/api/events/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          eventId: event.id,
          syncCalendar: true,
          reminder: '1_hour',
        }),
      });
      const data = (await res.json()) as { syncStatus?: string };

      setRegisteredEvents((prev) =>
        prev.map((item) =>
          item.id === event.id
            ? {
                ...item,
                syncState: data.syncStatus === 'SYNCED' ? 'SYNCED' : 'FAILED',
              }
            : item
        )
      );
    } catch {
      setRegisteredEvents((prev) =>
        prev.map((item) =>
          item.id === event.id ? { ...item, syncState: 'FAILED' } : item
        )
      );
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">My Events</h1>

      {/* Your DRL summary module */}
      <section className="rounded-xl border border-amber-700/40 bg-amber-50/40 p-5">
        <div className="flex items-center gap-2">
          <span className="rounded-full bg-amber-800 px-2.5 py-0.5 text-[11px] font-bold text-white">
            DRL
          </span>
          <h2 className="text-sm font-bold text-amber-950">
            Your DRL summary{' '}
            <span className="font-normal text-amber-900/80">
              (optional module)
            </span>
          </h2>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-3.5 sm:grid-cols-3">
          <div className="rounded-lg border border-amber-700/30 bg-white p-4">
            <p className="text-2xl font-bold text-amber-950">
              {drlSummary.eventsAttended}
            </p>
            <p className="mt-1 text-[11px] font-bold tracking-wider text-amber-900 uppercase">
              Events attended
            </p>
          </div>

          <div className="rounded-lg border border-amber-700/30 bg-white p-4">
            <p className="text-2xl font-bold text-amber-950">
              +{drlSummary.pointsEarned}
            </p>
            <p className="mt-1 text-[11px] font-bold tracking-wider text-amber-900 uppercase">
              Points earned
            </p>
          </div>

          <div className="rounded-lg border border-amber-700/30 bg-white p-4">
            <p className="text-2xl font-bold text-amber-950">
              {drlSummary.registeredDrlEvents}
            </p>
            <p className="mt-1 text-[11px] font-bold tracking-wider text-amber-900 uppercase">
              Registered DRL events
            </p>
          </div>
        </div>
      </section>

      {/* Tabs */}
      <div className="border-b border-slate-200">
        <nav className="-mb-px flex gap-6" aria-label="My Events tabs">
          {(
            [
              { id: 'registered', label: 'Registered' },
              { id: 'past', label: 'Past' },
              { id: 'saved', label: 'Saved' },
            ] as { id: EventTab; label: string }[]
          ).map((tab) => {
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`border-b-2 pb-3 text-sm font-semibold transition ${
                  isActive
                    ? 'border-[#0B4F9F] text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </nav>
      </div>

      {/* Event Cards List */}
      <div className="space-y-3.5">
        {filteredEvents.length > 0 ? (
          filteredEvents.map((event) => (
            <MyEventCard
              key={event.id}
              event={event}
              onUnregisterClick={(ev) => setEventToUnregister(ev)}
              onSyncClick={handleReSyncCalendar}
            />
          ))
        ) : (
          <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
            No events found in {activeTab}.
          </div>
        )}
      </div>

      {/* Unregister Confirmation Modal */}
      <UnregisterConfirmDialog
        isOpen={Boolean(eventToUnregister)}
        eventTitle={eventToUnregister?.title ?? ''}
        isSyncedToCalendar={eventToUnregister?.syncState === 'SYNCED'}
        isSubmitting={isUnregistering}
        onClose={() => setEventToUnregister(null)}
        onConfirm={handleConfirmUnregister}
      />
    </div>
  );
}

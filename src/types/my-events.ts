export type EventTab = 'registered' | 'past' | 'saved';

export type MyEventSyncState = 'NOT_SYNCED' | 'SYNCED' | 'FAILED';

export interface MyEventItem {
  id: string;
  slug: string;
  title: string;
  dateDisplay: string;
  timeDisplay: string;
  location: string;
  statusBadge: string;
  categoryTag: string;
  isDrl: boolean;
  extraTag?: string;
  organizerName: string;
  bannerUrl?: string | null;
  syncState: MyEventSyncState;
}

export interface DrlSummary {
  eventsAttended: number;
  pointsEarned: number;
  registeredDrlEvents: number;
}

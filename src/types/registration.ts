export interface EventTag {
  label: string;
  variant?: 'default' | 'highlight'; // e.g. 'Club' vs 'DRL'
}

export interface ScheduleConflict {
  eventName: string;
  timeRange: string; // e.g. "09:00-12:00"
}

export interface EventDetails {
  id: string;
  slug: string;
  title: string;
  dateDisplay: string; // e.g. "Sat 14 Nov"
  timeDisplay: string; // e.g. "08:00-11:00"
  startIso: string | null;
  endIso: string | null;
  location: string;
  tags: EventTag[];
  conflict?: ScheduleConflict | null;
}

export type ReminderOption = '1_day' | '1_hour' | 'both' | 'none';

export type RegistrationStep =
  | 'LOGGED_OUT'
  | 'CONFIRM'
  | 'OAUTH_CONSENT'
  | 'REMINDER'
  | 'SUCCESS'
  | 'SYNC_FAILED'
  | 'CONNECT_FAILED';

export type DemoEventStatus = "upcoming" | "happening" | "past";

export type DemoEvent = {
  slug: string;
  title: string;
  category: string;
  status: DemoEventStatus;
  format: "Online" | "Offline";
  dateISO: string;
  dateLabel: string;
  timeLabel: string;
  location: string;
  club: string;
  drl: boolean;
  tags: string[];
};

export const demoEvents: DemoEvent[] = [
  {
    slug: "intro-to-git",
    title: "Intro to Git & GitHub Workshop",
    category: "Workshop",
    status: "upcoming",
    format: "Offline",
    dateISO: "2026-12-05",
    dateLabel: "Sat 05 Dec",
    timeLabel: "09:00–11:30",
    location: "Room B4.12",
    club: "Coding Club",
    drl: true,
    tags: ["Workshop", "Club", "DRL"],
  },
  {
    slug: "tech-career-seminar",
    title: "Tech Career Seminar",
    category: "Seminar",
    status: "upcoming",
    format: "Online",
    dateISO: "2026-12-09",
    dateLabel: "Wed 09 Dec",
    timeLabel: "18:30–20:00",
    location: "Online · Meeting link",
    club: "Career Club",
    drl: false,
    tags: ["Seminar", "Online"],
  },
  {
    slug: "volunteer-day-briefing",
    title: "Volunteer Day Briefing",
    category: "Club",
    status: "upcoming",
    format: "Offline",
    dateISO: "2026-12-12",
    dateLabel: "Sat 12 Dec",
    timeLabel: "08:00–11:00",
    location: "Hall A1, Campus",
    club: "Volunteer Club",
    drl: true,
    tags: ["Club", "DRL"],
  },
  {
    slug: "club-recruitment-round-2",
    title: "Club Recruitment: Round 2",
    category: "Application",
    status: "upcoming",
    format: "Online",
    dateISO: "2026-12-17",
    dateLabel: "Thu 17 Dec",
    timeLabel: "All day",
    location: "Online form",
    club: "Design Club",
    drl: false,
    tags: ["Application", "Club"],
  },
  {
    slug: "hackathon-kickoff",
    title: "Hackathon Kickoff",
    category: "Workshop",
    status: "upcoming",
    format: "Online",
    dateISO: "2026-12-21",
    dateLabel: "Mon 21 Dec",
    timeLabel: "19:00",
    location: "Online · Meeting link",
    club: "Coding Club",
    drl: true,
    tags: ["Workshop", "DRL"],
  },
  {
    slug: "alumni-talk-careers-in-data",
    title: "Alumni Talk: Careers in Data",
    category: "Seminar",
    status: "upcoming",
    format: "Offline",
    dateISO: "2027-01-08",
    dateLabel: "Fri 08 Jan",
    timeLabel: "17:30",
    location: "Room C2.03",
    club: "Career Club",
    drl: false,
    tags: ["Seminar", "Offline"],
  },
  {
    slug: "ux-design-jam",
    title: "UX Design Jam",
    category: "Workshop",
    status: "upcoming",
    format: "Offline",
    dateISO: "2027-01-10",
    dateLabel: "Sun 10 Jan",
    timeLabel: "09:00–12:00",
    location: "Design Lab",
    club: "Design Club",
    drl: false,
    tags: ["Workshop", "Club"],
  },
  {
    slug: "robotics-open-lab",
    title: "Robotics Club Open Lab",
    category: "Club",
    status: "upcoming",
    format: "Offline",
    dateISO: "2027-01-12",
    dateLabel: "Tue 12 Jan",
    timeLabel: "14:00–17:00",
    location: "Engineering Lab",
    club: "Robotics Club",
    drl: true,
    tags: ["Club", "DRL"],
  },
  {
    slug: "research-poster-showcase",
    title: "Research Poster Showcase",
    category: "Seminar",
    status: "upcoming",
    format: "Offline",
    dateISO: "2027-01-15",
    dateLabel: "Fri 15 Jan",
    timeLabel: "13:00–16:00",
    location: "Hall A1, Campus",
    club: "HCMUS Research",
    drl: false,
    tags: ["Seminar", "Offline"],
  },
  {
    slug: "python-study-group",
    title: "Python Study Group",
    category: "Workshop",
    status: "upcoming",
    format: "Offline",
    dateISO: "2027-01-16",
    dateLabel: "Sat 16 Jan",
    timeLabel: "10:00–12:00",
    location: "Room B1.01",
    club: "Coding Club",
    drl: false,
    tags: ["Workshop", "Club"],
  },
  {
    slug: "startup-pitch-night",
    title: "Startup Pitch Night",
    category: "Club",
    status: "upcoming",
    format: "Offline",
    dateISO: "2027-01-19",
    dateLabel: "Tue 19 Jan",
    timeLabel: "18:00–20:00",
    location: "Campus Auditorium",
    club: "Startup Club",
    drl: true,
    tags: ["Club", "DRL"],
  },
  {
    slug: "community-volunteering-briefing",
    title: "Community Volunteering Briefing",
    category: "Club",
    status: "upcoming",
    format: "Offline",
    dateISO: "2027-01-23",
    dateLabel: "Sat 23 Jan",
    timeLabel: "08:00–12:00",
    location: "Main campus gate",
    club: "Volunteer Club",
    drl: true,
    tags: ["Club", "DRL"],
  },
  {
    slug: "data-day",
    title: "Data Day: Student Research Talks",
    category: "Seminar",
    status: "past",
    format: "Offline",
    dateISO: "2026-11-20",
    dateLabel: "Fri 20 Nov",
    timeLabel: "13:00–16:00",
    location: "Hall B, Campus",
    club: "HCMUS Research",
    drl: false,
    tags: ["Seminar", "Offline"],
  },
  {
    slug: "design-thinking-workshop",
    title: "Design Thinking Workshop",
    category: "Workshop",
    status: "past",
    format: "Offline",
    dateISO: "2026-11-12",
    dateLabel: "Thu 12 Nov",
    timeLabel: "09:00–11:30",
    location: "Design Lab",
    club: "Design Club",
    drl: false,
    tags: ["Workshop", "Club"],
  },
  {
    slug: "alumni-career-conversation",
    title: "Alumni Career Conversation",
    category: "Seminar",
    status: "past",
    format: "Online",
    dateISO: "2026-11-07",
    dateLabel: "Sat 07 Nov",
    timeLabel: "18:00–19:30",
    location: "Online · Meeting link",
    club: "Career Club",
    drl: false,
    tags: ["Seminar", "Online"],
  },
];

export function getDemoEvent(slug: string) {
  return demoEvents.find((event) => event.slug === slug);
}

export function getDemoEventStartIso(event: DemoEvent): string {
  const match = event.timeLabel.match(/(\d{2}):(\d{2})/);
  const hh = match?.[1] ?? "09";
  const mm = match?.[2] ?? "00";
  return `${event.dateISO}T${hh}:${mm}:00+07:00`;
}

export function getDemoEventEndIso(event: DemoEvent): string {
  const matches = [...event.timeLabel.matchAll(/(\d{2}):(\d{2})/g)];
  if (matches.length >= 2) {
    const end = matches[1];
    return `${event.dateISO}T${end[1]}:${end[2]}:00+07:00`;
  }
  const start = matches[0];
  if (start) {
    const hour = String(Math.min(23, Number(start[1]) + 1)).padStart(2, "0");
    return `${event.dateISO}T${hour}:${start[2]}:00+07:00`;
  }
  // All day fallback
  return `${event.dateISO}T17:00:00+07:00`;
}

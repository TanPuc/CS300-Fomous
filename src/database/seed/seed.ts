import dotenv from "dotenv";
import { getDefaultAdminEmail } from "../../lib/rbac";
import { closeDb } from "../client";
import {
  cancelEvent,
  createClub,
  createClubMembership,
  createEvent,
  createEventResource,
  createEventTag,
  createFeedFetchCheckpoint,
  createTag,
  createUser,
  findClubBySlug,
  findClubMembership,
  findEventBySlug,
  findEventTag,
  findFeedFetchCheckpointByTime,
  findTagBySlug,
  findUserByEmail,
  listEventResources,
  upsertSubscription,
  upsertTagSubscription,
  updateClub,
  updateUser,
  verifyClub,
} from "../repositories";
import type { EventResourceType, UserRole } from "../schema";

dotenv.config({ path: ".env.local" });
dotenv.config();

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const now = Date.now();

async function ensureUser(input: {
  email: string;
  fullName: string;
  role: UserRole;
  password?: string;
}) {
  const existing = await findUserByEmail(input.email);
  if (existing) {
    return existing;
  }
  return createUser({
    ...input,
    emailVerifiedAt: new Date(),
  });
}

async function ensureVerifiedClub(
  input: {
    name: string;
    slug: string;
    category: string;
    description: string;
    contactEmail: string;
    websiteUrl: string;
    feedSource: string;
  },
  organizerId: string,
  adminId: string,
) {
  let club = await findClubBySlug(input.slug);
  if (!club) {
    club = await createClub({
      ...input,
      status: "verified",
      verifiedBy: adminId,
      verifiedAt: new Date(),
      createdBy: organizerId,
    });
  } else {
    if (club.status !== "verified") {
      club = (await verifyClub(club.id, adminId)) ?? club;
    }
    if (!club.category && input.category) {
      club = (await updateClub(club.id, { category: input.category })) ?? club;
    }
  }

  const membership = await findClubMembership(club.id, organizerId);
  if (!membership) {
    await createClubMembership({
      clubId: club.id,
      userId: organizerId,
      grantedBy: adminId,
    });
  }

  return club;
}

async function ensureTag(
  input: {
    name: string;
    slug: string;
    description: string;
    color: string;
  },
  createdBy: string,
) {
  const existing = await findTagBySlug(input.slug);
  if (existing) {
    return existing;
  }
  return createTag({
    ...input,
    createdBy,
  });
}

interface SeedEventSpec {
  slug: string;
  title: string;
  description: string | null;
  bannerUrl?: string | null;
  clubSlug: string;
  startAt: Date;
  endAt: Date;
  registrationDeadline?: Date | null;
  locationName?: string | null;
  locationAddress?: string | null;
  meetingUrl?: string | null;
  registrationUrl?: string | null;
  publicationStatus: "draft" | "published" | "cancelled";
  tagSlugs: string[];
  resources?: Array<{
    resourceType: EventResourceType;
    title: string;
    url: string;
    description?: string;
    sortOrder: number;
  }>;
}

async function seed() {
  // Set DEFAULT_ADMIN_EMAIL to the administrator's verified Auth0 Gmail address.
  const defaultAdminEmail = getDefaultAdminEmail();
  const admin = await ensureUser({
    email: defaultAdminEmail ?? "admin@fomous.local",
    fullName: "Fomous Admin",
    role: "platform_admin",
    password: defaultAdminEmail ? undefined : "Password123!",
  });
  if (admin.role !== "platform_admin") {
    await updateUser(admin.id, { role: "platform_admin" });
  }

  const organizer = await ensureUser({
    email: "organizer@fomous.local",
    fullName: "Club Organizer",
    role: "club_organizer",
    password: "Password123!",
  });

  const student = await ensureUser({
    email: "student@fomous.local",
    fullName: "Sample Student",
    role: "student",
    password: "Password123!",
  });

  const clubSpecs = [
    {
      name: "Coding Club",
      slug: "coding-club",
      category: "Technology",
      description:
        "Software engineering workshops, open-source sprints, and hackathons for HCMUS students.",
      contactEmail: "coding@fomous.local",
      websiteUrl: "https://coding.hcmus.example.edu.vn",
      feedSource: "https://www.facebook.com/hcmus.coding",
    },
    {
      name: "Career Club",
      slug: "career-club",
      category: "Career",
      description:
        "Industry seminars, CV clinics, and alumni career panels connecting students with tech employers.",
      contactEmail: "career@fomous.local",
      websiteUrl: "https://career.hcmus.example.edu.vn",
      feedSource: "https://www.facebook.com/hcmus.career",
    },
    {
      name: "Volunteer Club",
      slug: "volunteer-club",
      category: "Volunteering",
      description:
        "Campus community service drives, orientation support, and social impact initiatives.",
      contactEmail: "volunteer@fomous.local",
      websiteUrl: "https://volunteer.hcmus.example.edu.vn",
      feedSource: "https://www.facebook.com/hcmus.volunteer",
    },
    {
      name: "Design Club",
      slug: "design-club",
      category: "Arts & Design",
      description:
        "UI/UX design jams, accessibility critiques, and creative studio cohorts.",
      contactEmail: "design@fomous.local",
      websiteUrl: "https://design.hcmus.example.edu.vn",
      feedSource: "https://www.facebook.com/hcmus.design",
    },
    {
      name: "Robotics Club",
      slug: "robotics-club",
      category: "Technology",
      description:
        "Embedded systems, autonomous rovers, and hardware prototyping open labs.",
      contactEmail: "robotics@fomous.local",
      websiteUrl: "https://robotics.hcmus.example.edu.vn",
      feedSource: "https://www.facebook.com/hcmus.robotics",
    },
    {
      name: "HCMUS Research",
      slug: "hcmus-research",
      category: "Academic",
      description:
        "Undergraduate research showcases, paper reading circles, and academic colloquia.",
      contactEmail: "research@fomous.local",
      websiteUrl: "https://research.hcmus.example.edu.vn",
      feedSource: "https://www.facebook.com/hcmus.research",
    },
  ];

  const clubMap = new Map<string, Awaited<ReturnType<typeof ensureVerifiedClub>>>();
  for (const spec of clubSpecs) {
    const club = await ensureVerifiedClub(spec, organizer.id, admin.id);
    clubMap.set(spec.slug, club);
  }

  const tagSpecs = [
    {
      name: "Workshop",
      slug: "workshop",
      description: "Hands-on technical and creative skill-building sessions.",
      color: "#2563EB",
    },
    {
      name: "Seminar",
      slug: "seminar",
      description: "Talks, panels, and research sharing from alumni and faculty.",
      color: "#7C3AED",
    },
    {
      name: "Club",
      slug: "club",
      description: "Club meetings, showcases, and community gatherings.",
      color: "#0D9488",
    },
    {
      name: "Application",
      slug: "application",
      description: "Recruitment rounds, fellowships, and open calls.",
      color: "#D97706",
    },
    {
      name: "Competition",
      slug: "competition",
      description: "Hackathons, coding contests, and design challenges.",
      color: "#DC2626",
    },
    {
      name: "Social",
      slug: "social",
      description: "Casual networking, mixers, and student meetups.",
      color: "#DB2777",
    },
    {
      name: "DRL",
      slug: "drl",
      description: "Eligible for Điểm Rèn Luyện student training points.",
      color: "#B45309",
    },
  ];

  const tagMap = new Map<string, Awaited<ReturnType<typeof ensureTag>>>();
  for (const spec of tagSpecs) {
    const tag = await ensureTag(spec, admin.id);
    tagMap.set(spec.slug, tag);
  }

  const eventSpecs: SeedEventSpec[] = [
    {
      slug: "intro-to-git-github-workshop",
      title: "Intro to Git & GitHub Workshop",
      description:
        "Hands-on Git branching, pull requests, and collaborative workflow lab for first- and second-year students.\n\nCapacity: 45 seats (bring your own laptop). Eligible for 5 DRL points upon full attendance.",
      clubSlug: "coding-club",
      startAt: new Date(now - 1 * HOUR),
      endAt: new Date(now + 2 * HOUR),
      registrationDeadline: new Date(now - 2 * HOUR),
      locationName: "Room B4.12",
      locationAddress: "227 Nguyen Van Cu, District 5, Ho Chi Minh City",
      registrationUrl: "https://forms.gle/fomous-intro-git",
      publicationStatus: "published",
      tagSlugs: ["workshop", "club", "drl"],
    },
    {
      slug: "tech-career-qa-drop-in",
      title: "Tech Career Q&A Drop-in Session",
      description:
        "Live portfolio and resume feedback with senior HCMUS alumni working in software engineering and data science.\n\nCapacity: Open online session (up to 200 participants). DRL credit verified via Zoom check-in.",
      clubSlug: "career-club",
      startAt: new Date(now - 30 * MINUTE),
      endAt: new Date(now + 90 * MINUTE),
      meetingUrl: "https://meet.google.com/fomous-career-qa",
      registrationUrl: "https://forms.gle/fomous-career-qa",
      publicationStatus: "published",
      tagSlugs: ["seminar", "drl"],
    },
    {
      slug: "volunteer-day-campus-briefing",
      title: "Volunteer Day Campus Briefing",
      description:
        "Mandatory orientation and team assignment briefing for the Winter Campus Outreach & Green Drive.\n\nCapacity: 120 volunteers. Refreshments and volunteer kits will be distributed at check-in.",
      clubSlug: "volunteer-club",
      startAt: new Date(now + 2 * DAY),
      endAt: new Date(now + 2 * DAY + 3 * HOUR),
      registrationDeadline: new Date(now + 1 * DAY),
      locationName: "Hall A1, Campus",
      locationAddress: "227 Nguyen Van Cu, District 5, Ho Chi Minh City",
      registrationUrl: "https://forms.gle/fomous-volunteer-day",
      publicationStatus: "published",
      tagSlugs: ["club", "drl"],
    },
    {
      slug: "hcmus-interdisciplinary-ai-civic-tech-hackathon-kickoff-2026",
      title:
        "HCMUS Annual Interdisciplinary Software Engineering, Artificial Intelligence, and Civic Tech Hackathon Kickoff & Team Formation Symposium",
      description:
        "Opening keynote, challenge track reveal, mentor matchmaking, and API credits distribution for all hackathon teams.\n\nCapacity: 180 in-person seats + unlimited livestream viewers. Hybrid participation supported.",
      clubSlug: "coding-club",
      startAt: new Date(now + 5 * DAY),
      endAt: new Date(now + 5 * DAY + 3 * HOUR),
      registrationDeadline: new Date(now + 4 * DAY),
      locationName: "Hall I, Building I",
      locationAddress: "227 Nguyen Van Cu, District 5, Ho Chi Minh City",
      meetingUrl: "https://meet.google.com/fomous-hackathon-kickoff",
      registrationUrl: "https://forms.gle/fomous-hackathon-kickoff",
      publicationStatus: "published",
      tagSlugs: ["competition", "workshop", "drl"],
    },
    {
      slug: "club-recruitment-round-2-portfolio",
      title: "Design Club Recruitment: Round 2 Portfolio Review",
      description:
        "Online portfolio walkthrough and Q&A for shortlisted Spring cohort candidates.\n\nCapacity: 30 cohort slots across UI/UX, Brand, and Motion tracks.",
      clubSlug: "design-club",
      startAt: new Date(now + 9 * DAY),
      endAt: new Date(now + 9 * DAY + 2 * HOUR),
      registrationDeadline: new Date(now + 7 * DAY),
      meetingUrl: "https://meet.google.com/fomous-design-r2",
      registrationUrl: "https://forms.gle/fomous-design-recruitment",
      publicationStatus: "published",
      tagSlugs: ["application", "club"],
    },
    {
      slug: "ux-design-jam-accessibility-sprint",
      title: "UX Design Jam: Accessibility Sprint",
      description:
        "A 3-hour rapid prototyping studio focused on inclusive campus tools, keyboard navigation, and WCAG AA color contrast.\n\nCapacity: 25 studio seats (small-group critique format).",
      clubSlug: "design-club",
      startAt: new Date(now + 14 * DAY),
      endAt: new Date(now + 14 * DAY + 3 * HOUR),
      registrationDeadline: new Date(now + 12 * DAY),
      locationName: "Design Lab, Building C",
      locationAddress: "Linh Trung Campus, Thu Duc City, Ho Chi Minh City",
      registrationUrl: "https://forms.gle/fomous-ux-jam",
      publicationStatus: "published",
      tagSlugs: ["workshop", "club"],
    },
    {
      slug: "robotics-open-lab-autonomous-rover",
      title: "Robotics Club Open Lab: Autonomous Rover Demo",
      description:
        "Tour the Robotics Lab, test ROS 2 navigation stacks on the student rover prototype, and sign up for hardware build teams.\n\nCapacity: 60 visitors across two lab rotations.",
      clubSlug: "robotics-club",
      startAt: new Date(now + 18 * DAY),
      endAt: new Date(now + 18 * DAY + 3 * HOUR),
      locationName: "Engineering Lab F2.04",
      locationAddress: "Linh Trung Campus, Thu Duc City, Ho Chi Minh City",
      registrationUrl: "https://forms.gle/fomous-robotics-lab",
      publicationStatus: "published",
      tagSlugs: ["club", "workshop", "drl"],
    },
    {
      slug: "community-open-mic-study-jam",
      title: "Community Open Mic & Exam Study Jam",
      description: null,
      bannerUrl: null,
      clubSlug: "volunteer-club",
      startAt: new Date(now + 35 * DAY),
      endAt: new Date(now + 35 * DAY + 2 * HOUR),
      registrationDeadline: null,
      locationName: "Student Courtyard",
      locationAddress: null,
      meetingUrl: null,
      registrationUrl: null,
      publicationStatus: "published",
      tagSlugs: ["social"],
    },
    {
      slug: "data-day-student-research-talks",
      title: "Data Day: Student Research Talks",
      description:
        "Lightning talks from undergraduate researchers covering NLP for Vietnamese corpora, computer vision, and applied machine learning.\n\nCapacity: 250 auditorium seats. Slides and recap notes are attached below.",
      clubSlug: "hcmus-research",
      startAt: new Date(now - 7 * DAY),
      endAt: new Date(now - 7 * DAY + 3 * HOUR),
      locationName: "Hall B, Campus",
      locationAddress: "227 Nguyen Van Cu, District 5, Ho Chi Minh City",
      registrationUrl: "https://forms.gle/fomous-data-day",
      publicationStatus: "published",
      tagSlugs: ["seminar", "drl"],
      resources: [
        {
          resourceType: "recap",
          title: "Data Day 2026 Summary & Speaker Notes",
          url: "https://research.hcmus.example.edu.vn/recaps/data-day",
          description: "Key takeaways from all six student research talks.",
          sortOrder: 0,
        },
        {
          resourceType: "slides",
          title: "Combined Slide Deck (PDF)",
          url: "https://research.hcmus.example.edu.vn/slides/data-day.pdf",
          description: "Downloadable presentation slides shared by speakers.",
          sortOrder: 1,
        },
      ],
    },
    {
      slug: "alumni-talk-software-data-careers",
      title: "Alumni Talk: Navigating Software & Data Careers",
      description:
        "Past panel featuring three HCMUS graduates sharing lessons on internships, system design interviews, and graduate study.\n\nCapacity: Unlimited online livestream.",
      clubSlug: "career-club",
      startAt: new Date(now - 18 * DAY),
      endAt: new Date(now - 18 * DAY + 90 * MINUTE),
      meetingUrl: "https://meet.google.com/fomous-alumni-data",
      publicationStatus: "published",
      tagSlugs: ["seminar"],
      resources: [
        {
          resourceType: "video",
          title: "Full Panel Recording",
          url: "https://video.hcmus.example.edu.vn/alumni-talk-data",
          description: "90-minute recorded session with chapter markers.",
          sortOrder: 0,
        },
        {
          resourceType: "link",
          title: "Curated Internship & Reading List",
          url: "https://career.hcmus.example.edu.vn/resources/alumni-qa",
          description: "Links recommended by the panelists during Q&A.",
          sortOrder: 1,
        },
      ],
    },
    {
      slug: "spring-festival-internal-draft",
      title: "Spring Tech Festival Planning (Internal Draft)",
      description: "Draft schedule under organizer review. Should stay hidden from public feed.",
      clubSlug: "volunteer-club",
      startAt: new Date(now + 20 * DAY),
      endAt: new Date(now + 20 * DAY + 4 * HOUR),
      locationName: "Main Campus Courtyard",
      publicationStatus: "draft",
      tagSlugs: ["club"],
    },
    {
      slug: "outdoor-stargazing-cancelled",
      title: "Outdoor Rooftop Stargazing Night",
      description: "Cancelled due to monsoon weather forecast.",
      clubSlug: "hcmus-research",
      startAt: new Date(now + 11 * DAY),
      endAt: new Date(now + 11 * DAY + 2 * HOUR),
      locationName: "Building B Rooftop",
      publicationStatus: "cancelled",
      tagSlugs: ["social"],
    },
  ];

  for (const spec of eventSpecs) {
    const club = clubMap.get(spec.clubSlug);
    if (!club) {
      throw new Error(`Missing seeded club for slug ${spec.clubSlug}`);
    }

    let event = await findEventBySlug(spec.slug);
    if (!event) {
      const initialStatus =
        spec.publicationStatus === "cancelled" ? "published" : spec.publicationStatus;

      event = await createEvent({
        slug: spec.slug,
        title: spec.title,
        description: spec.description,
        bannerUrl: spec.bannerUrl ?? null,
        clubId: club.id,
        createdBy: organizer.id,
        startAt: spec.startAt,
        endAt: spec.endAt,
        registrationDeadline: spec.registrationDeadline ?? null,
        locationName: spec.locationName ?? null,
        locationAddress: spec.locationAddress ?? null,
        meetingUrl: spec.meetingUrl ?? null,
        registrationUrl: spec.registrationUrl ?? null,
        publicationStatus: initialStatus,
      });

      if (spec.publicationStatus === "cancelled") {
        event = (await cancelEvent(event.id)) ?? event;
      }
    }

    for (const tagSlug of spec.tagSlugs) {
      const tag = tagMap.get(tagSlug);
      if (!tag) continue;
      const existingTag = await findEventTag(event.id, tag.id);
      if (!existingTag) {
        await createEventTag({ eventId: event.id, tagId: tag.id });
      }
    }

    if (spec.resources && spec.resources.length > 0) {
      const existingResources = await listEventResources({
        eventId: event.id,
        limit: 100,
      });
      const existingKeys = new Set(
        existingResources.items.map((r) => `${r.resourceType}:${r.url}`),
      );
      for (const resource of spec.resources) {
        const key = `${resource.resourceType}:${resource.url}`;
        if (!existingKeys.has(key)) {
          await createEventResource({
            eventId: event.id,
            resourceType: resource.resourceType,
            title: resource.title,
            url: resource.url,
            description: resource.description ?? null,
            sortOrder: resource.sortOrder,
            addedBy: organizer.id,
          });
        }
      }
    }
  }

  const codingClub = clubMap.get("coding-club");
  if (codingClub) {
    await upsertSubscription({ userId: student.id, clubId: codingClub.id });
  }

  for (const tagSlug of ["drl", "workshop"]) {
    const tag = tagMap.get(tagSlug);
    if (tag) {
      await upsertTagSubscription({ userId: student.id, tagId: tag.id });
    }
  }

  for (const fetchTime of ["05:00", "12:00", "18:00"]) {
    const existingCheckpoint = await findFeedFetchCheckpointByTime(fetchTime);
    if (!existingCheckpoint) {
      await createFeedFetchCheckpoint({ fetchTime, createdBy: admin.id });
    }
  }

  console.log("Seed complete (idempotent).");
  console.log("Seeded admin, organizer, and student accounts.");
  console.log("Local password for all seeded users: Password123!");
}

seed()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeDb();
  });

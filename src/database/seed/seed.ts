import "dotenv/config";
import { count } from "drizzle-orm";
import { closeDb, db } from "../client";
import {
  createClub,
  createClubMembership,
  createEvent,
  createEventResource,
  createEventTag,
  createFeedFetchCheckpoint,
  createTag,
  createUser,
  upsertSubscription,
} from "../repositories";
import { users } from "../schema";

const DAY = 24 * 60 * 60 * 1000;
const now = Date.now();

async function seed() {
  const [existing] = await db.select({ value: count() }).from(users);
  if ((existing?.value ?? 0) > 0) {
    console.log("Seed skipped: users already exist.");
    return;
  }

  const admin = await createUser({
    email: "admin@fomous.local",
    fullName: "Fomous Admin",
    role: "platform_admin",
    password: "Password123!",
    emailVerifiedAt: new Date(),
  });
  const organizer = await createUser({
    email: "organizer@fomous.local",
    fullName: "Club Organizer",
    role: "club_organizer",
    password: "Password123!",
    emailVerifiedAt: new Date(),
  });
  const student = await createUser({
    email: "student@fomous.local",
    fullName: "Sample Student",
    role: "student",
    password: "Password123!",
    emailVerifiedAt: new Date(),
  });

  const club = await createClub({
    name: "Fomous Demo Club",
    slug: "fomous-demo-club",
    description: "A sample verified club for local development.",
    contactEmail: "club@fomous.local",
    feedSource: "https://www.facebook.com/fomous.demo",
    status: "verified",
    verifiedBy: admin.id,
    verifiedAt: new Date(),
    createdBy: organizer.id,
  });

  await createClubMembership({
    clubId: club.id,
    userId: organizer.id,
    grantedBy: admin.id,
  });

  const [workshopTag, socialTag] = await Promise.all([
    createTag({
      name: "Workshop",
      slug: "workshop",
      description: "Hands-on sessions",
      color: "#2563EB",
      createdBy: admin.id,
    }),
    createTag({
      name: "Social",
      slug: "social",
      description: "Community and networking",
      color: "#DB2777",
      createdBy: admin.id,
    }),
  ]);

  const upcoming = await createEvent({
    slug: "intro-to-nextjs",
    title: "Intro to Next.js",
    description: "A sample published event.",
    clubId: club.id,
    createdBy: organizer.id,
    startAt: new Date(now + 7 * DAY),
    endAt: new Date(now + 7 * DAY + 2 * 60 * 60 * 1000),
    locationName: "HCMUS Campus",
    publicationStatus: "published",
  });

  const archived = await createEvent({
    slug: "welcome-social",
    title: "Welcome Social",
    description: "A past event with recap material.",
    clubId: club.id,
    createdBy: organizer.id,
    startAt: new Date(now - 14 * DAY),
    endAt: new Date(now - 14 * DAY + 2 * 60 * 60 * 1000),
    locationName: "Student Center",
    publicationStatus: "published",
  });

  await createEvent({
    slug: "draft-ideas",
    title: "Draft Ideas Session",
    description: "Not published yet.",
    clubId: club.id,
    createdBy: organizer.id,
    startAt: new Date(now + 30 * DAY),
    endAt: new Date(now + 30 * DAY + 60 * 60 * 1000),
  });

  await Promise.all([
    createEventTag({ eventId: upcoming.id, tagId: workshopTag.id }),
    createEventTag({ eventId: archived.id, tagId: socialTag.id }),
    createEventResource({
      eventId: archived.id,
      resourceType: "recap",
      title: "Welcome Social recap",
      url: "https://example.com/recaps/welcome-social",
      addedBy: organizer.id,
    }),
    upsertSubscription({ userId: student.id, clubId: club.id }),
    createFeedFetchCheckpoint({ fetchTime: "05:00", createdBy: admin.id }),
    createFeedFetchCheckpoint({ fetchTime: "12:00", createdBy: admin.id }),
    createFeedFetchCheckpoint({ fetchTime: "18:00", createdBy: admin.id }),
  ]);

  console.log("Seed complete.");
  console.log("Users: admin@fomous.local / organizer@fomous.local / student@fomous.local");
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

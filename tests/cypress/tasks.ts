import { generateSessionCookie } from "@auth0/nextjs-auth0/testing";
import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import dotenv from "dotenv";
import pg from "pg";

dotenv.config({ path: ".env.local" });
dotenv.config();

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function getPool(): pg.Pool {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Configure .env.local or .env before running Cypress tests.",
    );
  }
  return new pg.Pool({
    connectionString,
    connectionTimeoutMillis: 5000,
  });
}

async function ensureUser(
  client: pg.PoolClient,
  input: {
    email: string;
    fullName: string;
    role: "student" | "club_organizer" | "platform_admin";
    password?: string;
  },
): Promise<string> {
  const existing = await client.query<{ id: string }>(
    "SELECT id FROM users WHERE email = $1 LIMIT 1",
    [input.email],
  );
  if (existing.rows[0]) {
    return existing.rows[0].id;
  }

  const passwordHash = input.password
    ? await bcrypt.hash(input.password, 12)
    : null;

  const inserted = await client.query<{ id: string }>(
    `INSERT INTO users (email, full_name, role, password_hash, email_verified_at)
     VALUES ($1, $2, $3, $4, now())
     ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email
     RETURNING id`,
    [input.email, input.fullName, input.role, passwordHash],
  );
  return inserted.rows[0].id;
}

async function ensureVerifiedClub(
  client: pg.PoolClient,
  input: {
    name: string;
    slug: string;
    description?: string | null;
    contactEmail?: string | null;
    websiteUrl?: string | null;
    feedSource?: string | null;
  },
  createdBy: string,
  verifiedBy: string,
  organizerId?: string,
): Promise<string> {
  const existing = await client.query<{ id: string }>(
    `SELECT id FROM clubs
     WHERE slug = $1
     ORDER BY deleted_at NULLS FIRST
     LIMIT 1`,
    [input.slug],
  );

  let clubId: string;
  if (existing.rows[0]) {
    clubId = existing.rows[0].id;
    await client.query(
      `UPDATE clubs
       SET name = $2,
           description = COALESCE($3, description),
           contact_email = COALESCE($4, contact_email),
           website_url = COALESCE($5, website_url),
           feed_source = COALESCE($6, feed_source),
           status = 'verified',
           verified_by = COALESCE(verified_by, $7),
           verified_at = COALESCE(verified_at, now()),
           deleted_at = NULL
       WHERE id = $1`,
      [
        clubId,
        input.name,
        input.description ?? null,
        input.contactEmail ?? null,
        input.websiteUrl ?? null,
        input.feedSource ?? null,
        verifiedBy,
      ],
    );
  } else {
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO clubs (
         name, slug, description, contact_email, website_url, feed_source,
         status, verified_by, verified_at, created_by
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'verified', $7, now(), $8)
       RETURNING id`,
      [
        input.name,
        input.slug,
        input.description ?? null,
        input.contactEmail ?? null,
        input.websiteUrl ?? null,
        input.feedSource ?? null,
        verifiedBy,
        createdBy,
      ],
    );
    clubId = inserted.rows[0].id;
  }

  if (organizerId) {
    await client.query(
      `INSERT INTO club_memberships (club_id, user_id, granted_by)
       VALUES ($1, $2, $3)
       ON CONFLICT (club_id, user_id) DO NOTHING`,
      [clubId, organizerId, verifiedBy],
    );
  }

  return clubId;
}

async function ensureTag(
  client: pg.PoolClient,
  input: {
    slug: string;
    name: string;
    description?: string | null;
    color?: string | null;
  },
  createdBy: string,
): Promise<string> {
  await client.query(
    `INSERT INTO tags (slug, name, description, color, is_active, created_by)
     VALUES ($1, $2, $3, $4, true, $5)
     ON CONFLICT (slug) DO NOTHING`,
    [
      input.slug,
      input.name,
      input.description ?? null,
      input.color ?? null,
      createdBy,
    ],
  );
  const row = await client.query<{ id: string }>(
    "SELECT id FROM tags WHERE slug = $1 LIMIT 1",
    [input.slug],
  );
  return row.rows[0].id;
}

async function linkEventTags(
  client: pg.PoolClient,
  eventId: string,
  tagSlugs: string[],
): Promise<void> {
  if (tagSlugs.length === 0) return;
  await client.query(
    `INSERT INTO event_tags (event_id, tag_id)
     SELECT $1, id FROM tags WHERE slug = ANY($2::text[])
     ON CONFLICT (event_id, tag_id) DO NOTHING`,
    [eventId, tagSlugs],
  );
}

export async function createSystemFixture(options: {
  linkedCalendar?: boolean;
  pastRegistration?: boolean;
  feed?: boolean;
  feedSourceFields?: boolean;
  activeRun?: boolean;
  clubNamePrefix?: string;
  tagNamePrefix?: string;
} = {}) {
  const database = process.env.FOMOUS_SYSTEM_TEST_DATABASE_URL;
  const secret = process.env.AUTH0_SECRET;
  if (!database || database !== process.env.DATABASE_URL || !secret) {
    throw new Error("Run system specs with pnpm test:e2e:system to provision a disposable database.");
  }

  const key = randomUUID().slice(0, 12);
  const pool = getPool();
  const client = await pool.connect();
  const now = Date.now();
  const startAt = new Date(now + 3 * DAY);
  const endAt = new Date(startAt.getTime() + 2 * HOUR);
  const alias = async (label: string, role: Parameters<typeof ensureUser>[1]["role"]) => {
    const email = `${label}-${key}@example.test`;
    const fullName = `System ${label} ${key}`;
    const sub = `auth0|system-${label}-${key}`;
    const id = await ensureUser(client, { email, fullName, role });
    await client.query("UPDATE users SET auth0_subject=$1 WHERE id=$2", [sub, id]);
    const session = await generateSessionCookie({
      user: { sub, email, name: fullName, email_verified: true },
      tokenSet: { accessToken: "system-cypress-fixture", expiresAt: Math.floor(now / 1000) + 3600 },
    }, { secret });
    return { id, email, name: fullName, session };
  };

  try {
    await client.query("BEGIN");
    const student = await alias("student", "student");
    const otherStudent = await alias("visitor", "student");
    const organizer = await alias("organizer", "club_organizer");
    const otherOrganizer = await alias("outside", "club_organizer");
    const admin = await alias("administrator", "platform_admin");
    const club = {
      id: "",
      slug: `system-club-${key}`,
      name: `${options.clubNamePrefix ?? "System Club"} ${key}`,
    };
    club.id = await ensureVerifiedClub(client, club, organizer.id, admin.id, organizer.id);
    const otherClub = { id: "", slug: `other-club-${key}`, name: `Other Club ${key}` };
    otherClub.id = await ensureVerifiedClub(client, otherClub, otherOrganizer.id, admin.id, otherOrganizer.id);
    const tag = { id: "", slug: `system-workshop-${key}`, name: `${options.tagNamePrefix ?? "Workshop"} ${key}` };
    tag.id = await ensureTag(client, tag, admin.id);
    await ensureTag(client, { slug: "drl", name: "ĐRL" }, admin.id);

    const event = async (label: string, status: "draft" | "published", start: Date | null, end: Date | null) => {
      const title = `System ${label} ${key}`;
      const slug = `system-${label}-${key}`;
      const venue = `Fixture Hall ${key}`;
      const { rows: [row] } = await client.query<{ id: string }>(
        `INSERT INTO events (title,slug,club_id,created_by,description,publication_status,
          published_at,start_at,end_at,location_name,capacity)
         VALUES ($1,$2,$3,$4,'Synthetic campus event for system testing.',$5::event_publication_status,
          CASE WHEN $5::event_publication_status = 'published' THEN now() ELSE null END,$6,$7,$8,40)
         RETURNING id`,
        [title, slug, club.id, organizer.id, status, start, end, venue],
      );
      await linkEventTags(client, row.id, [tag.slug]);
      return { id: row.id, title, slug, venue };
    };
    const upcoming = await event("workshop", "published", startAt, endAt);
    const archived = await event("recap", "published", new Date(now - 3 * DAY), new Date(now - 3 * DAY + HOUR));
    const draft = await event("draft", "draft", startAt, endAt);
    const unscheduled = await event("unscheduled", "published", null, null);

    if (options.pastRegistration) {
      await client.query(
        `INSERT INTO event_registrations (user_id, event_id, registered_at)
         VALUES ($1, $2, $3)`,
        [student.id, archived.id, new Date(now - 4 * DAY)],
      );
    }

    await client.query(
      `INSERT INTO event_resources (event_id,resource_type,title,url,sort_order,added_by)
       VALUES ($1,'photos','Campus photo one','https://media.example.test/photo-one.png',1,$2),
              ($1,'photos','Campus photo two','https://media.example.test/photo-two.png',2,$2),
              ($1,'slides','Campus slides','https://media.example.test/slides.pdf',3,$2),
              ($1,'recap','Campus recap notes','https://notes.example.test/recap',4,$2)`,
      [archived.id, organizer.id],
    );

    if (options.linkedCalendar) {
      await client.query(
        `INSERT INTO calendar_connections (user_id,provider_account_id,account_email,access_token,token_expires_at)
         VALUES ($1,$2,$3,'synthetic-calendar-token',now()+interval '1 hour')`,
        [student.id, key, student.email],
      );
    }

    const feed = [];
    if (options.feed) {
      for (const [status, source] of [["pending", "fbb"], ["rejected", "hcmus_main"], ["approved", "fbb"]]) {
        const url = `https://sources.example.test/${key}/${status}`;
        const title = `Feed ${status} ${key}`;
        await client.query(
          `INSERT INTO feed_posts (url,source_site,status,title,body_text,content_hash)
           VALUES ($1,$2,'ok',$3,'Original source text for the review fixture',$4)`,
          [url, source, title, key],
        );
        const { rows: [row] } = await client.query<{ id: string }>(
          `INSERT INTO feed_extracted_events (post_url,content_hash,prompt_version,is_event,title,description,
            banner_url,location_name,start_at,end_at,review_status)
           VALUES ($1,$2,'fixture',true,$3,'Synthetic extracted event','https://media.example.test/photo-one.png',
             'Review Hall',$4,$5,$6) RETURNING id`,
          [url, key, title, startAt, endAt, status],
        );
        if (options.feedSourceFields && status === "pending") {
          await client.query(
            "UPDATE feed_posts SET tags = $2, outbound_links = $3, image_urls = $4, body_html = $5 WHERE url = $1",
            [url, JSON.stringify([`  ${tag.name.toUpperCase()}  `]), JSON.stringify(["https://example.test/signup"]),
              JSON.stringify(["https://example.test/poster.png"]), "<p>Original source text for the review fixture</p>"],
          );
          await client.query(
            "UPDATE feed_extracted_events SET extracted_tags = $2, is_event = false, title = NULL WHERE id = $1",
            [row.id, JSON.stringify([tag.slug, "unmapped-keyword"])],
          );
        }
        feed.push({ id: row.id, status, source, title });
      }
    }
    let feedRunId: string | undefined;
    const feedError = `Synthetic fetch error ${key}`;
    if (options.activeRun || options.feed) {
      const { rows: [run] } = await client.query<{ id: string }>(
        `INSERT INTO feed_fetch_runs(source_site, status, triggered_by, error_message)
         VALUES ('fbb', $1, $2, $3) RETURNING id`,
        [options.activeRun ? "running" : "failed", admin.id, options.activeRun ? null : feedError],
      );
      feedRunId = run.id;
      if (!options.activeRun) {
        await client.query(
          `INSERT INTO feed_fetch_errors(run_id, url, source_site, error)
           VALUES ($1, $2, 'fbb', $3)`,
          [feedRunId, `https://sources.example.test/${key}/failed`, feedError],
        );
      }
    }

    await client.query("COMMIT");
    return { key, student, otherStudent, organizer, otherOrganizer, admin, club, otherClub, tag,
      upcoming, archived, draft, unscheduled, feed, feedRunId, feedError,
      startAt: startAt.toISOString(), endAt: endAt.toISOString() };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

const CALENDAR_FIXTURES: Array<{
  slug: string;
  title: string;
  start: string;
  end: string;
  tags: string[];
  url?: string | null;
  deadline?: string | null;
  status?: "published" | "draft" | "deleted";
}> = [
  {
    slug: "robot-lab",
    title: "Robot Lab",
    start: "07T09:15",
    end: "07T10:45",
    tags: ["workshop", "drl"],
    url: "https://example.test/register",
  },
  {
    slug: "career-seminar",
    title: "Career Seminar",
    start: "07T10:00",
    end: "07T11:00",
    tags: ["seminar"],
    url: "https://example.test/register",
    deadline: "2000-01-01",
  },
  {
    slug: "robot-social",
    title: "Robot Social",
    start: "07T11:00",
    end: "07T12:00",
    tags: ["workshop"],
  },
  {
    slug: "night-lab",
    title: "Night Lab",
    start: "06T23:30",
    end: "07T00:30",
    tags: ["seminar"],
  },
  {
    slug: "english-night",
    title: "English Night",
    start: "06T23:00",
    end: "06T23:45",
    tags: [],
  },
  {
    slug: "recruitment",
    title: "Recruitment R2",
    start: "08T12:00",
    end: "08T14:00",
    tags: ["application"],
  },
  {
    slug: "hidden-draft",
    title: "Draft meeting",
    start: "07T11:00",
    end: "07T12:00",
    tags: [],
    status: "draft",
  },
  {
    slug: "removed-event",
    title: "Removed event",
    start: "07T11:00",
    end: "07T12:00",
    tags: [],
    status: "deleted",
  },
];

export async function ensureCalendarFixtures(): Promise<null> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const userId = await ensureUser(client, {
      email: "calendar@example.test",
      fullName: "Calendar Organizer",
      role: "platform_admin",
    });

    const clubId = await ensureVerifiedClub(
      client,
      {
        name: "Campus Computing",
        slug: "campus-computing",
      },
      userId,
      userId,
    );

    for (const [slug, name] of [
      ["workshop", "Workshop"],
      ["seminar", "Seminar"],
      ["drl", "ĐRL"],
      ["application", "Application"],
    ] as const) {
      await ensureTag(client, { slug, name }, userId);
    }

    for (const fixture of CALENDAR_FIXTURES) {
      const startAt = `2026-12-${fixture.start}+07:00`;
      const endAt = `2026-12-${fixture.end}+07:00`;
      const registrationUrl = fixture.url ?? null;
      const registrationDeadline = fixture.deadline ?? null;

      if (fixture.status === "deleted") {
        await client.query(
          `UPDATE events SET deleted_at = COALESCE(deleted_at, now())
           WHERE slug = $1 AND deleted_at IS NULL`,
          [fixture.slug],
        );
        const existingDeleted = await client.query<{ id: string }>(
          "SELECT id FROM events WHERE slug = $1 LIMIT 1",
          [fixture.slug],
        );
        if (!existingDeleted.rows[0]) {
          await client.query(
            `INSERT INTO events (
               slug, title, description, created_by, club_id,
               start_at, end_at, location_name, registration_url,
               registration_deadline, publication_status, published_at, deleted_at
             )
             VALUES ($1, $2, 'Campus event for students', $3, $4, $5, $6, 'Hall A', $7, $8, 'published', now(), now())`,
            [
              fixture.slug,
              fixture.title,
              userId,
              clubId,
              startAt,
              endAt,
              registrationUrl,
              registrationDeadline,
            ],
          );
        }
        continue;
      }

      const publicationStatus =
        fixture.status === "draft" ? "draft" : "published";

      const existing = await client.query<{ id: string }>(
        `SELECT id FROM events
         WHERE slug = $1
         ORDER BY deleted_at NULLS FIRST
         LIMIT 1`,
        [fixture.slug],
      );

      let eventId: string;
      if (existing.rows[0]) {
        eventId = existing.rows[0].id;
        await client.query(
          `UPDATE events
           SET title = $2,
               description = 'Campus event for students',
               club_id = $3,
               start_at = $4,
               end_at = $5,
               location_name = 'Hall A',
               registration_url = $6,
               registration_deadline = $7,
               deleted_at = NULL
           WHERE id = $1`,
          [
            eventId,
            fixture.title,
            clubId,
            startAt,
            endAt,
            registrationUrl,
            registrationDeadline,
          ],
        );
      } else {
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO events (
             slug, title, description, created_by, club_id,
             start_at, end_at, location_name, registration_url,
             registration_deadline, publication_status, published_at
           )
           VALUES ($1, $2, 'Campus event for students', $3, $4, $5, $6, 'Hall A', $7, $8, $9, $10)
           RETURNING id`,
          [
            fixture.slug,
            fixture.title,
            userId,
            clubId,
            startAt,
            endAt,
            registrationUrl,
            registrationDeadline,
            publicationStatus,
            publicationStatus === "published" ? new Date() : null,
          ],
        );
        eventId = inserted.rows[0].id;
      }

      await linkEventTags(client, eventId, fixture.tags);
    }

    await client.query("COMMIT");
    return null;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

export async function prepareCalendarRegistrationFixtures() {
  const secret = process.env.AUTH0_SECRET;
  if (!secret) throw new Error("AUTH0_SECRET is not set.");

  const now = Date.now();
  const schedules = [
    { slug: "robot-lab", startHours: 24, deadlineHours: null },
    { slug: "robot-social", startHours: 26, deadlineHours: null },
    { slug: "career-seminar", startHours: 28, deadlineHours: -2 },
    { slug: "recruitment", startHours: -24, deadlineHours: null },
  ];
  const dates: Record<string, string> = {};
  const pool = getPool();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    for (const { slug, startHours, deadlineHours } of schedules) {
      const startAt = new Date(now + startHours * HOUR);
      const endAt = new Date(startAt.getTime() + HOUR);
      const deadline = deadlineHours === null ? null : new Date(now + deadlineHours * HOUR);
      const result = await client.query(
        `UPDATE events SET start_at = $2, end_at = $3, registration_deadline = $4
         WHERE slug = $1 AND publication_status = 'published' AND deleted_at IS NULL`,
        [slug, startAt, endAt, deadline],
      );
      if (result.rowCount !== 1) throw new Error(`Missing calendar registration fixture: ${slug}`);
      dates[slug] = new Date(startAt.getTime() + 7 * HOUR).toISOString().slice(0, 10);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }

  const session = await generateSessionCookie({
    user: {
      sub: "auth0|calendar-registrant",
      email: "calendar-registrant@example.test",
      name: "Calendar Registrant",
      email_verified: true,
    },
    tokenSet: { accessToken: "calendar-registration-fixture", expiresAt: Math.floor(now / 1000) + 3600 },
  }, { secret });

  return { dates, session };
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
    resourceType: "recap" | "slides" | "photos" | "video" | "link" | "other";
    title: string;
    url: string;
    description?: string;
    sortOrder: number;
  }>;
}

export async function ensureEventGridFixtures(): Promise<null> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    // Soft-delete 2026 calendar fixtures so /events totals, pagination, and sort order are deterministic.
    const calendarSlugs = CALENDAR_FIXTURES.filter(
      (item) => item.status !== "deleted",
    ).map((item) => item.slug);

    await client.query(
      `UPDATE events
       SET deleted_at = COALESCE(deleted_at, now())
       WHERE slug = ANY($1::text[]) AND deleted_at IS NULL`,
      [calendarSlugs],
    );
    await client.query(
      `UPDATE clubs
       SET deleted_at = COALESCE(deleted_at, now())
       WHERE slug = 'campus-computing' AND deleted_at IS NULL`,
    );

    const adminId = await ensureUser(client, {
      email: "admin@fomous.local",
      fullName: "Fomous Admin",
      role: "platform_admin",
      password: "Password123!",
    });
    const organizerId = await ensureUser(client, {
      email: "organizer@fomous.local",
      fullName: "Club Organizer",
      role: "club_organizer",
      password: "Password123!",
    });
    await ensureUser(client, {
      email: "student@fomous.local",
      fullName: "Sample Student",
      role: "student",
      password: "Password123!",
    });

    const clubSpecs = [
      {
        name: "Coding Club",
        slug: "coding-club",
        description:
          "Software engineering workshops, open-source sprints, and hackathons for HCMUS students.",
        contactEmail: "coding@fomous.local",
        websiteUrl: "https://coding.hcmus.example.edu.vn",
        feedSource: "https://www.facebook.com/hcmus.coding",
      },
      {
        name: "Career Club",
        slug: "career-club",
        description:
          "Industry seminars, CV clinics, and alumni career panels connecting students with tech employers.",
        contactEmail: "career@fomous.local",
        websiteUrl: "https://career.hcmus.example.edu.vn",
        feedSource: "https://www.facebook.com/hcmus.career",
      },
      {
        name: "Volunteer Club",
        slug: "volunteer-club",
        description:
          "Campus community service drives, orientation support, and social impact initiatives.",
        contactEmail: "volunteer@fomous.local",
        websiteUrl: "https://volunteer.hcmus.example.edu.vn",
        feedSource: "https://www.facebook.com/hcmus.volunteer",
      },
      {
        name: "Design Club",
        slug: "design-club",
        description:
          "UI/UX design jams, accessibility critiques, and creative studio cohorts.",
        contactEmail: "design@fomous.local",
        websiteUrl: "https://design.hcmus.example.edu.vn",
        feedSource: "https://www.facebook.com/hcmus.design",
      },
      {
        name: "Robotics Club",
        slug: "robotics-club",
        description:
          "Embedded systems, autonomous rovers, and hardware prototyping open labs.",
        contactEmail: "robotics@fomous.local",
        websiteUrl: "https://robotics.hcmus.example.edu.vn",
        feedSource: "https://www.facebook.com/hcmus.robotics",
      },
      {
        name: "HCMUS Research",
        slug: "hcmus-research",
        description:
          "Undergraduate research showcases, paper reading circles, and academic colloquia.",
        contactEmail: "research@fomous.local",
        websiteUrl: "https://research.hcmus.example.edu.vn",
        feedSource: "https://www.facebook.com/hcmus.research",
      },
    ];

    const clubMap = new Map<string, string>();
    for (const spec of clubSpecs) {
      const clubId = await ensureVerifiedClub(
        client,
        spec,
        organizerId,
        adminId,
        organizerId,
      );
      clubMap.set(spec.slug, clubId);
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
        description:
          "Talks, panels, and research sharing from alumni and faculty.",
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

    for (const spec of tagSpecs) {
      await ensureTag(client, spec, adminId);
    }

    const now = Date.now();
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
        description:
          "Draft schedule under organizer review. Should stay hidden from public feed.",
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
      const clubId = clubMap.get(spec.clubSlug);
      if (!clubId) {
        throw new Error(`Missing club for slug ${spec.clubSlug}`);
      }

      const existing = await client.query<{ id: string }>(
        `SELECT id FROM events
         WHERE slug = $1
         ORDER BY deleted_at NULLS FIRST
         LIMIT 1`,
        [spec.slug],
      );

      let eventId: string;
      if (existing.rows[0]) {
        eventId = existing.rows[0].id;
        await client.query(
          `UPDATE events
           SET start_at = $2,
               end_at = $3,
               registration_deadline = $4,
               deleted_at = NULL
           WHERE id = $1`,
          [
            eventId,
            spec.startAt,
            spec.endAt,
            spec.registrationDeadline ?? null,
          ],
        );
      } else {
        const initialStatus =
          spec.publicationStatus === "cancelled"
            ? "published"
            : spec.publicationStatus;

        const inserted = await client.query<{ id: string }>(
          `INSERT INTO events (
             slug, title, description, banner_url, club_id, created_by,
             start_at, end_at, registration_deadline, location_name,
             location_address, meeting_url, registration_url,
             publication_status, published_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
           RETURNING id`,
          [
            spec.slug,
            spec.title,
            spec.description,
            spec.bannerUrl ?? null,
            clubId,
            organizerId,
            spec.startAt,
            spec.endAt,
            spec.registrationDeadline ?? null,
            spec.locationName ?? null,
            spec.locationAddress ?? null,
            spec.meetingUrl ?? null,
            spec.registrationUrl ?? null,
            initialStatus,
            initialStatus === "published" ? new Date() : null,
          ],
        );
        eventId = inserted.rows[0].id;

        if (spec.publicationStatus === "cancelled") {
          await client.query(
            `UPDATE events
             SET publication_status = 'cancelled',
                 cancelled_at = COALESCE(cancelled_at, now())
             WHERE id = $1`,
            [eventId],
          );
        }
      }

      await linkEventTags(client, eventId, spec.tagSlugs);

      if (spec.resources && spec.resources.length > 0) {
        for (const resource of spec.resources) {
          await client.query(
            `INSERT INTO event_resources (
               event_id, resource_type, title, url, description, sort_order, added_by
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7)
             ON CONFLICT (event_id, resource_type, url) DO NOTHING`,
            [
              eventId,
              resource.resourceType,
              resource.title,
              resource.url,
              resource.description ?? null,
              resource.sortOrder,
              organizerId,
            ],
          );
        }
      }
    }

    await client.query("COMMIT");
    return null;
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

export async function ensureProfileFixtures(): Promise<Record<string, string>> {
  const secret = process.env.AUTH0_SECRET;
  if (!secret) {
    throw new Error(
      "AUTH0_SECRET is not set. Configure .env.local or .env before running profile Cypress tests.",
    );
  }

  const student = {
    sub: "auth0|profile-student",
    email: "profile-student@example.test",
    name: "Auth0 Name",
    email_verified: true,
  };
  const organizer = {
    sub: "auth0|profile-organizer",
    email: "profile-organizer@example.test",
    name: "Other Account",
    email_verified: true,
  };

  const fixtureEmails = [
    student.email,
    organizer.email,
    "profile-linked@example.test",
    "profile-admin@example.test",
    "profile-inactive@example.test",
    "profile-new@example.test",
    "unverified@example.test",
  ];
  const fixtureSubjects = [
    student.sub,
    organizer.sub,
    "auth0|linked",
    "auth0|inactive",
    "auth0|new-student",
    "auth0|unverified",
    "auth0|conflict",
    "auth0|admin",
  ];

  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    await client.query(
      `DELETE FROM users
       WHERE email = ANY($1::text[])
          OR auth0_subject = ANY($2::text[])`,
      [fixtureEmails, fixtureSubjects],
    );

    await client.query(
      `INSERT INTO users (email, full_name, role, auth0_subject, is_active) VALUES
       ($1, 'Saved Student Name', 'student', null, true),
       ($2, 'Other Account', 'club_organizer', $3, true),
       ('profile-linked@example.test', 'Linked Student', 'student', 'auth0|linked', true),
       ('profile-admin@example.test', 'Administrator', 'platform_admin', null, true),
       ('profile-inactive@example.test', 'Inactive Student', 'student', 'auth0|inactive', false)`,
      [student.email, organizer.email, organizer.sub],
    );

    await client.query("UPDATE users SET faculty = $2 WHERE email = $1", [
      student.email,
      "Information Technology",
    ]);

    await client.query(
      `INSERT INTO calendar_connections (user_id, provider_account_id, account_email, access_token, token_expires_at)
       SELECT id, 'google-fixture', 'calendar@example.test', 'private-calendar-token', now() + interval '1 hour'
       FROM users WHERE email = $1`,
      [organizer.email],
    );

    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
    await pool.end();
  }

  const identities = {
    student,
    organizer,
    provision: {
      ...student,
      sub: "auth0|new-student",
      email: "profile-new@example.test",
      name: "New Student",
    },
    unverified: {
      ...student,
      sub: "auth0|unverified",
      email: "unverified@example.test",
      email_verified: false,
    },
    conflict: {
      ...student,
      email: "profile-linked@example.test",
      sub: "auth0|conflict",
    },
    admin: {
      ...student,
      sub: "auth0|admin",
      email: "profile-admin@example.test",
    },
    inactive: {
      ...student,
      sub: "auth0|inactive",
      email: "profile-inactive@example.test",
    },
  };
  const tokenSet = {
    accessToken: "profile-fixture",
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
  };

  return Object.fromEntries(
    await Promise.all(
      Object.entries(identities).map(async ([key, user]) => [
        key,
        await generateSessionCookie({ user, tokenSet }, { secret }),
      ]),
    ),
  );
}

export async function expireSystemEvent(eventId: string): Promise<null> {
  const database = process.env.FOMOUS_SYSTEM_TEST_DATABASE_URL;
  if (!database || database !== process.env.DATABASE_URL) {
    throw new Error("expireSystemEvent requires FOMOUS_SYSTEM_TEST_DATABASE_URL.");
  }
  const pool = getPool();
  try {
    const startAt = new Date(Date.now() - 3 * HOUR);
    const endAt = new Date(Date.now() - HOUR);
    await pool.query(
      "UPDATE events SET start_at = $2, end_at = $3 WHERE id = $1",
      [eventId, startAt, endAt],
    );
    return null;
  } finally {
    await pool.end();
  }
}

export async function createOverlappingSystemEvent(input: {
  clubId: string;
  createdBy: string;
  tagSlug: string;
  key: string;
  startAt: string;
  endAt: string;
}): Promise<{ id: string; slug: string; title: string }> {
  const database = process.env.FOMOUS_SYSTEM_TEST_DATABASE_URL;
  if (!database || database !== process.env.DATABASE_URL) {
    throw new Error("createOverlappingSystemEvent requires FOMOUS_SYSTEM_TEST_DATABASE_URL.");
  }
  const pool = getPool();
  const client = await pool.connect();
  try {
    const title = `System overlap ${input.key}`;
    const slug = `system-overlap-${input.key}`;
    const { rows: [row] } = await client.query<{ id: string }>(
      `INSERT INTO events (title,slug,club_id,created_by,description,publication_status,
        published_at,start_at,end_at,location_name,capacity)
       VALUES ($1,$2,$3,$4,'Overlapping synthetic event.','published',now(),$5,$6,'Overlap Hall',40)
       RETURNING id`,
      [title, slug, input.clubId, input.createdBy, new Date(input.startAt), new Date(input.endAt)],
    );
    await linkEventTags(client, row.id, [input.tagSlug]);
    return { id: row.id, slug, title };
  } finally {
    client.release();
    await pool.end();
  }
}

export async function listSystemEmailDeliveries(recipientEmail: string): Promise<Array<{
  templateType: string;
  status: string;
  subject: string;
}>> {
  const database = process.env.FOMOUS_SYSTEM_TEST_DATABASE_URL;
  if (!database || database !== process.env.DATABASE_URL) {
    throw new Error("listSystemEmailDeliveries requires FOMOUS_SYSTEM_TEST_DATABASE_URL.");
  }
  const pool = getPool();
  try {
    const { rows } = await pool.query<{
      template_type: string;
      status: string;
      subject: string;
    }>(
      `SELECT template_type, status, subject
       FROM email_deliveries
       WHERE lower(recipient_email) = lower($1)
       ORDER BY created_at DESC`,
      [recipientEmail],
    );
    return rows.map((row) => ({
      templateType: row.template_type,
      status: row.status,
      subject: row.subject,
    }));
  } finally {
    await pool.end();
  }
}

export async function tagSystemEventDrl(eventId: string): Promise<null> {
  const database = process.env.FOMOUS_SYSTEM_TEST_DATABASE_URL;
  if (!database || database !== process.env.DATABASE_URL) {
    throw new Error("tagSystemEventDrl requires FOMOUS_SYSTEM_TEST_DATABASE_URL.");
  }
  const pool = getPool();
  const client = await pool.connect();
  try {
    await linkEventTags(client, eventId, ["drl"]);
    await client.query("UPDATE events SET drl_points = 5 WHERE id = $1", [eventId]);
    return null;
  } finally {
    client.release();
    await pool.end();
  }
}

export async function mintAdminTestSession(input: {
  sub: string;
  email: string;
  name: string;
  offsetSeconds?: number;
}): Promise<{ cookie: string; loginAt: string }> {
  const secret = process.env.AUTH0_SECRET;
  if (!secret) {
    throw new Error("AUTH0_SECRET is not set.");
  }
  const nowSec = Math.floor(Date.now() / 1000);
  const createdAt = nowSec + (input.offsetSeconds ?? 5);
  const cookie = await generateSessionCookie(
    {
      user: {
        sub: input.sub,
        email: input.email,
        name: input.name,
        email_verified: true,
      },
      tokenSet: {
        accessToken: "admin-fresh-fixture",
        expiresAt: nowSec + 3600,
      },
      internal: {
        sid: `fresh-${nowSec}`,
        createdAt,
      },
    },
    { secret },
  );
  return { cookie, loginAt: new Date(createdAt * 1000).toISOString() };
}

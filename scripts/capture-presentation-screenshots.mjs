import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { generateSessionCookie } from "@auth0/nextjs-auth0/testing";
import cypress from "cypress";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";
import { compile as compileTailwind } from "tailwindcss";

const require = createRequire(import.meta.url);

async function buildTailwindOverlayCss() {
  const twTheme = require.resolve("tailwindcss/theme.css");
  const twUtils = require.resolve("tailwindcss/utilities.css");
  const cssInput = [
    '@import "tailwindcss/theme.css";',
    '@import "tailwindcss/utilities.css";',
  ].join("\n");
  const compiler = await compileTailwind(cssInput, {
    loadStylesheet: async (id) => {
      const target = id === "tailwindcss/theme.css" ? twTheme : twUtils;
      return {
        path: target,
        base: path.dirname(target),
        content: readFileSync(target, "utf8"),
      };
    },
  });
  const sourceFiles = [
    "src/components/registration/RegistrationFlowModal.tsx",
    "src/components/registration/RegistrationConfirmation.tsx",
    "src/components/registration/EventRegistrationSection.tsx",
    "src/components/organizer/EventFormWorkspace.tsx",
  ];
  const raw = sourceFiles.map((f) => readFileSync(f, "utf8")).join("\n");
  const candidates = Array.from(new Set(raw.match(/[a-zA-Z0-9_:/.\-[\]()%!]+/g) || []));
  const compiled = compiler.build(candidates);
  return `:root { --fomous-blue: #003f88; --fomous-blue-hover: #00316b; }\n${compiled}`;
}

const appHost = "127.0.0.1";
const outDir = path.resolve("presentation/images/ui");
mkdirSync(outDir, { recursive: true });

const containerName = `fomous-presentation-shots-${randomUUID()}`;
const docker = (...args) =>
  execFileSync("docker", args, { encoding: "utf8", windowsHide: true }).trim();

async function reservePort() {
  const srv = createServer();
  srv.listen(0, appHost);
  await once(srv, "listening");
  const { port } = srv.address();
  const closed = once(srv, "close");
  srv.close();
  await closed;
  return port;
}

async function seedPresentationDb(pool) {
  // Users: Admin, Organizer, Student + extra sample students for realistic counts
  const adminRes = await pool.query(
    `INSERT INTO users (email, full_name, role, auth0_subject, student_id, faculty, is_active, email_verified_at)
     VALUES ($1, $2, 'platform_admin', 'auth0|pres-admin', '24125017', 'Information Technology', true, now())
     RETURNING id`,
    ["phuc.admin@hcmus.edu.vn", "Huỳnh Tấn Phúc"],
  );
  const adminId = adminRes.rows[0].id;

  const orgRes = await pool.query(
    `INSERT INTO users (email, full_name, role, auth0_subject, student_id, faculty, is_active, email_verified_at)
     VALUES ($1, $2, 'club_organizer', 'auth0|pres-organizer', '24125069', 'Information Technology', true, now())
     RETURNING id`,
    ["minh.organizer@hcmus.edu.vn", "Huỳnh Khánh Minh"],
  );
  const organizerId = orgRes.rows[0].id;

  const studentRes = await pool.query(
    `INSERT INTO users (email, full_name, role, auth0_subject, student_id, faculty, is_active, email_verified_at, digest_frequency, digest_drl_only)
     VALUES ($1, $2, 'student', 'auth0|pres-student', '24125037', 'Information Technology', true, now(), 'weekly', true)
     RETURNING id`,
    ["nhan.student@hcmus.edu.vn", "Trần Khánh Nhân"],
  );
  const studentId = studentRes.rows[0].id;

  // Google Calendar connection row for student (token values are dummy local fixture strings)
  await pool.query(
    `INSERT INTO calendar_connections (user_id, provider, provider_account_id, account_email, access_token, refresh_token, token_expires_at, scope)
     VALUES ($1, 'google', 'gcal-pres-student', 'nhan.student@hcmus.edu.vn', 'dummy-token', 'dummy-refresh', now() + interval '1 hour', 'https://www.googleapis.com/auth/calendar.events')`,
    [studentId],
  );

  // Verified clubs
  const clubDefs = [
    ["Coding Club", "coding-club", "Technology", "Software engineering workshops, open-source sprints, and hackathons at HCMUS."],
    ["Career Club", "career-club", "Career", "Industry seminars, CV clinics, and alumni career panels."],
    ["Design Club", "design-club", "Arts & Design", "UI/UX design jams, accessibility critiques, and creative studios."],
    ["Robotics Club", "robotics-club", "Technology", "Embedded systems, autonomous rovers, and hardware prototyping labs."],
    ["Volunteer Club", "volunteer-club", "Volunteering", "Campus community service drives and student outreach initiatives."],
    ["HCMUS Research", "hcmus-research", "Academic", "Undergraduate research showcases and academic colloquia."],
  ];
  const clubs = {};
  for (const [name, slug, category, description] of clubDefs) {
    const r = await pool.query(
      `INSERT INTO clubs (name, slug, category, description, status, contact_email, website_url, verified_by, verified_at, created_by)
       VALUES ($1, $2, $3, $4, 'verified', $5, $6, $7, now(), $8)
       RETURNING id`,
      [name, slug, category, description, `${slug}@hcmus.edu.vn`, `https://${slug}.hcmus.edu.vn`, adminId, organizerId],
    );
    clubs[slug] = r.rows[0].id;
    await pool.query(
      `INSERT INTO club_memberships (club_id, user_id, granted_by) VALUES ($1, $2, $3)`,
      [clubs[slug], organizerId, adminId],
    );
  }

  // Tags (including system DRL tag)
  const tagDefs = [
    ["Workshop", "workshop", "#2563EB", false],
    ["Seminar", "seminar", "#7C3AED", false],
    ["Club", "club", "#0D9488", false],
    ["Application", "application", "#D97706", false],
    ["Competition", "competition", "#DC2626", false],
    ["Social", "social", "#DB2777", false],
    ["ĐRL", "drl", "#B45309", true],
  ];
  const tags = {};
  for (const [name, slug, color, isSystem] of tagDefs) {
    const r = await pool.query(
      `INSERT INTO tags (name, slug, description, color, is_system, created_by)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id`,
      [name, slug, `${name} campus events`, color, isSystem, adminId],
    );
    tags[slug] = r.rows[0].id;
  }

  // Curated December 2026 & January 2027 events (matching current local date 2026-12-29)
  const eventDefs = [
    {
      slug: "hcmus-ai-hackathon-kickoff",
      title: "HCMUS AI & Civic Tech Hackathon Kickoff 2026",
      description:
        "Join our flagship interdisciplinary hackathon kickoff featuring opening keynotes from HCMUS faculty and industry mentors, challenge track reveals, team formation, and cloud API credits.\n\nAll participating students who attend check-in and submit a prototype receive 5 Điểm Rèn Luyện (category 3.1). Bring your student ID and laptop.",
      bannerUrl: "/bn2-1.jpg",
      club: "coding-club",
      startAt: "2026-12-30T09:00:00+07:00",
      endAt: "2026-12-30T12:00:00+07:00",
      deadline: "2026-12-29T23:59:00+07:00",
      locationName: "Hall I, Building I",
      locationAddress: "227 Nguyễn Văn Cừ, District 5, Ho Chi Minh City",
      meetingUrl: "https://meet.google.com/hcmus-hackathon-2026",
      registrationUrl: "https://forms.gle/hcmus-ai-hackathon",
      capacity: 180,
      drlPoints: 5,
      drlCategory: "3.1",
      tags: ["competition", "workshop", "drl"],
      resources: [
        ["slides", "Hackathon Track Guide & Rules (PDF)", "https://coding.hcmus.edu.vn/hackathon-guide.pdf", "Official scoring rubric and dataset links."],
        ["link", "Starter GitHub Repository", "https://github.com/hcmus-coding/hackathon-starter", "Next.js & FastAPI template repos for teams."],
      ],
    },
    {
      slug: "tech-career-cv-clinic",
      title: "Tech Career Seminar & Alumni CV Clinic",
      description:
        "Interactive panel with HCMUS alumni engineers from leading product companies covering internship interviews, portfolio reviews, and career growth in AI and software engineering.",
      bannerUrl: null,
      club: "career-club",
      startAt: "2026-12-30T10:00:00+07:00",
      endAt: "2026-12-30T12:00:00+07:00",
      deadline: "2026-12-30T08:00:00+07:00",
      locationName: "Room B4.12",
      locationAddress: "227 Nguyễn Văn Cừ, District 5, Ho Chi Minh City",
      meetingUrl: "https://meet.google.com/hcmus-career-clinic",
      registrationUrl: "https://forms.gle/hcmus-career-clinic",
      capacity: 120,
      drlPoints: 3,
      drlCategory: "2.2",
      tags: ["seminar", "drl"],
    },
    {
      slug: "ux-accessibility-design-jam",
      title: "UX Design Jam: Accessibility Sprint",
      description:
        "A 3-hour rapid prototyping studio focused on inclusive campus interfaces, keyboard navigation, and WCAG AA contrast checks.",
      bannerUrl: null,
      club: "design-club",
      startAt: "2026-12-31T14:00:00+07:00",
      endAt: "2026-12-31T17:00:00+07:00",
      deadline: "2026-12-31T10:00:00+07:00",
      locationName: "Design Lab, Building C",
      locationAddress: "Linh Trung Campus, Thủ Đức City",
      registrationUrl: "https://forms.gle/hcmus-ux-jam",
      capacity: 40,
      drlPoints: 3,
      drlCategory: "3.2",
      tags: ["workshop", "club", "drl"],
    },
    {
      slug: "autonomous-rover-open-lab",
      title: "Robotics Club Open Lab: Autonomous Rover Demo",
      description:
        "Tour the Robotics Lab, test ROS 2 navigation stacks on the student rover prototype, and join hardware build teams for Spring 2027.",
      bannerUrl: "/bn2-1.jpg",
      club: "robotics-club",
      startAt: "2027-01-03T09:00:00+07:00",
      endAt: "2027-01-03T12:00:00+07:00",
      deadline: "2027-01-02T18:00:00+07:00",
      locationName: "Engineering Lab F2.04",
      locationAddress: "Linh Trung Campus, Thủ Đức City",
      registrationUrl: "https://forms.gle/hcmus-rover-lab",
      capacity: 60,
      drlPoints: 4,
      drlCategory: "3.1",
      tags: ["club", "workshop", "drl"],
    },
    {
      slug: "spring-volunteer-orientation",
      title: "Spring Green Campaign Volunteer Briefing",
      description:
        "Orientation and team assignment briefing for the annual student community outreach and campus sustainability drive.",
      bannerUrl: null,
      club: "volunteer-club",
      startAt: "2026-12-23T13:30:00+07:00",
      endAt: "2026-12-23T16:00:00+07:00",
      locationName: "Hall A1, Campus",
      locationAddress: "227 Nguyễn Văn Cừ, District 5, Ho Chi Minh City",
      drlPoints: 5,
      drlCategory: "4.1",
      tags: ["club", "drl"],
    },
    {
      slug: "design-club-recruitment-r2",
      title: "Design Club Recruitment: Round 2 Portfolio Review",
      description:
        "Online portfolio walkthrough and Q&A for shortlisted Spring cohort candidates across UI/UX, Brand, and Motion tracks.",
      bannerUrl: null,
      club: "design-club",
      startAt: "2026-12-28T19:00:00+07:00",
      endAt: "2026-12-28T21:00:00+07:00",
      meetingUrl: "https://meet.google.com/hcmus-design-r2",
      tags: ["application", "club"],
    },
    {
      slug: "data-day-research-showcase",
      title: "Data Day: Undergraduate Research Talks",
      description:
        "Lightning talks from HCMUS researchers covering Vietnamese NLP, medical imaging, and applied machine learning.",
      bannerUrl: "/bn2-1.jpg",
      club: "hcmus-research",
      startAt: "2026-12-18T08:30:00+07:00",
      endAt: "2026-12-18T11:30:00+07:00",
      locationName: "Hall B, Building B",
      locationAddress: "227 Nguyễn Văn Cừ, District 5, Ho Chi Minh City",
      drlPoints: 5,
      drlCategory: "3.4",
      tags: ["seminar", "drl"],
      resources: [
        ["recap", "Data Day 2026 Summary & Notes", "https://research.hcmus.edu.vn/recaps/data-day", "Key findings from six student talks."],
        ["slides", "Combined Speaker Slide Deck (PDF)", "https://research.hcmus.edu.vn/slides/data-day.pdf", "All speaker presentations."],
        ["video", "Full Auditorium Recording", "https://youtube.com/watch?v=hcmus-data-day", "90-minute talk archive."],
      ],
    },
    {
      slug: "midterm-study-jam-social",
      title: "Community Open Mic & Study Jam",
      description:
        "Evening acoustic open mic and collaborative exam review tables hosted in the main courtyard.",
      bannerUrl: null,
      club: "volunteer-club",
      startAt: "2026-12-20T18:00:00+07:00",
      endAt: "2026-12-20T20:30:00+07:00",
      locationName: "Student Courtyard",
      locationAddress: "227 Nguyễn Văn Cừ, District 5, Ho Chi Minh City",
      tags: ["social"],
    },
    {
      slug: "git-github-crash-course",
      title: "Intro to Git & Collaborative Workflows",
      description:
        "Hands-on Git branching, pull requests, and CI checks lab for CS300 and freshman students.",
      bannerUrl: null,
      club: "coding-club",
      startAt: "2026-12-12T09:00:00+07:00",
      endAt: "2026-12-12T11:30:00+07:00",
      locationName: "Room F1.02",
      locationAddress: "227 Nguyễn Văn Cừ, District 5, Ho Chi Minh City",
      drlPoints: 3,
      drlCategory: "3.1",
      tags: ["workshop", "club", "drl"],
    },
    {
      slug: "math-colloquium-draft",
      title: "Spring Applied ML Reading Group (Draft)",
      description: "Internal draft awaiting schedule confirmation.",
      bannerUrl: null,
      club: "hcmus-research",
      startAt: "2027-01-12T14:00:00+07:00",
      endAt: "2027-01-12T16:00:00+07:00",
      locationName: "Room E2.01",
      status: "draft",
      tags: ["seminar"],
    },
  ];

  for (const ev of eventDefs) {
    const pubStatus = ev.status ?? "published";
    const row = await pool.query(
      `INSERT INTO events
       (slug, title, description, banner_url, club_id, created_by, capacity, drl_points, drl_category,
        start_at, end_at, registration_deadline, location_name, location_address, meeting_url, registration_url,
        publication_status, published_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
       RETURNING id`,
      [
        ev.slug,
        ev.title,
        ev.description,
        ev.bannerUrl ?? null,
        clubs[ev.club],
        organizerId,
        ev.capacity ?? null,
        ev.drlPoints ?? null,
        ev.drlCategory ?? null,
        ev.startAt,
        ev.endAt,
        ev.deadline ?? null,
        ev.locationName ?? null,
        ev.locationAddress ?? null,
        ev.meetingUrl ?? null,
        ev.registrationUrl ?? null,
        pubStatus,
        pubStatus === "published" ? new Date() : null,
      ],
    );
    const eventId = row.rows[0].id;
    for (const tagSlug of ev.tags) {
      await pool.query(
        `INSERT INTO event_tags (event_id, tag_id) VALUES ($1, $2)`,
        [eventId, tags[tagSlug]],
      );
    }
    if (ev.resources) {
      for (let i = 0; i < ev.resources.length; i++) {
        const [type, title, url, description] = ev.resources[i];
        await pool.query(
          `INSERT INTO event_resources (event_id, resource_type, title, url, description, sort_order, added_by)
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [eventId, type, title, url, description, i, organizerId],
        );
      }
    }
  }

  // Subscriptions for student
  await pool.query(
    `INSERT INTO user_club_subscriptions (user_id, club_id, notify_email) VALUES ($1, $2, true), ($1, $3, true), ($1, $4, false)`,
    [studentId, clubs["coding-club"], clubs["career-club"], clubs["design-club"]],
  );
  await pool.query(
    `INSERT INTO user_tag_subscriptions (user_id, tag_id, notify_email) VALUES ($1, $2, true), ($1, $3, true)`,
    [studentId, tags["drl"], tags["workshop"]],
  );

  // Feed pipeline checkpoint, run, post & Gemini-extracted pending review items
  for (const t of ["05:00", "12:00", "18:00"]) {
    await pool.query(
      `INSERT INTO feed_fetch_checkpoints (fetch_time, created_by) VALUES ($1, $2)`,
      [t, adminId],
    );
  }
  await pool.query(
    `INSERT INTO feed_fetch_runs (source_site, run_type, triggered_by, status, started_at, finished_at, items_fetched, events_extracted)
     VALUES ('fit.hcmus.edu.vn', 'full', $1, 'succeeded', now() - interval '2 hours', now() - interval '118 minutes', 14, 3)`,
    [adminId],
  );
  const feedPosts = [
    [
      "https://fit.hcmus.edu.vn/vn/default.aspx?tabid=404&post=2026-llm-seminar",
      "fit.hcmus.edu.vn",
      "Hội thảo: Ứng dụng Mô hình Ngôn ngữ Lớn trong Kỹ nghệ Phần mềm",
      "Khoa Công nghệ Thông tin kính mời sinh viên tham dự hội thảo chuyên đề về LLM & Agentic Systems vào ngày 05/01/2027 tại Giảng đường I, 227 Nguyễn Văn Cừ. Sinh viên tham dự được cộng 4 Điểm Rèn Luyện.",
      "hash-llm-2026",
      "LLM & Agentic Software Engineering Seminar",
      "Faculty of IT invites HCMUS students to an afternoon seminar on large language models and AI-assisted software engineering.",
      "2027-01-05T13:30:00+07:00",
      "2027-01-05T16:00:00+07:00",
      "Hall I, Building I",
      "coding-club",
      4,
      "3.1",
      ["seminar", "drl"],
    ],
    [
      "https://fbb.hcmus.edu.vn/vi/thong-bao/ngay-hoi-khoa-hoc-su-song-2027",
      "fbb.hcmus.edu.vn",
      "Ngày hội Khoa học Sự sống HCMUS 2027",
      "Khoa Sinh học - Công nghệ Sinh học tổ chức triển lãm đề tài sinh viên và giao lưu doanh nghiệp vào ngày 08/01/2027 tại cơ sở Linh Trung.",
      "hash-fbb-2027",
      "HCMUS Life Sciences Exhibition & Career Fair 2027",
      "Student research poster exhibition and biotech industry networking day at Linh Trung Campus.",
      "2027-01-08T08:00:00+07:00",
      "2027-01-08T15:00:00+07:00",
      "Building F Courtyard, Linh Trung",
      "hcmus-research",
      5,
      "3.4",
      ["club", "drl"],
    ],
  ];
  for (const [
    url, site, rawTitle, body, hash, exTitle, exDesc, startAt, endAt, loc, clubSlug, drlPts, drlCat, exTags,
  ] of feedPosts) {
    await pool.query(
      `INSERT INTO feed_posts (url, source_site, status, title, published_at, body_text, content_hash)
       VALUES ($1, $2, 'ok', $3, now() - interval '3 hours', $4, $5)`,
      [url, site, rawTitle, body, hash],
    );
    await pool.query(
      `INSERT INTO feed_extracted_events
       (post_url, content_hash, prompt_version, is_event, llm_reason, event_type, title, description,
        start_at, end_at, location_name, extracted_tags, club_id, tag_ids, drl_points, drl_category, review_status)
       VALUES ($1, $2, 'v2', true, 'Contains explicit date, venue, and HCMUS student invitation with DRL credit.', 'event', $3, $4,
        $5, $6, $7, $8::jsonb, $9, $10::jsonb, $11, $12, 'pending')`,
      [
        url,
        hash,
        exTitle,
        exDesc,
        startAt,
        endAt,
        loc,
        JSON.stringify(exTags),
        clubs[clubSlug],
        JSON.stringify(exTags.map((t) => tags[t])),
        drlPts,
        drlCat,
      ],
    );
  }
}

async function mintSessions(secret) {
  const nowSec = Math.floor(Date.now() / 1000);
  const tokenSet = { accessToken: "pres-token", expiresAt: nowSec + 3600 };
  const users = {
    student: { sub: "auth0|pres-student", email: "nhan.student@hcmus.edu.vn", name: "Trần Khánh Nhân", email_verified: true },
    organizer: { sub: "auth0|pres-organizer", email: "minh.organizer@hcmus.edu.vn", name: "Huỳnh Khánh Minh", email_verified: true },
    admin: { sub: "auth0|pres-admin", email: "phuc.admin@hcmus.edu.vn", name: "Huỳnh Tấn Phúc", email_verified: true },
  };
  return Object.fromEntries(
    await Promise.all(
      Object.entries(users).map(async ([k, user]) => [
        k,
        await generateSessionCookie(
          { user, tokenSet, internal: { sid: `pres-sid-${k}`, createdAt: nowSec - 60 } },
          { secret },
        ),
      ]),
    ),
  );
}

let server;
let created = false;
try {
  if (!existsSync(".next/BUILD_ID")) {
    throw new Error("Missing .next/BUILD_ID. Run `pnpm exec next build --webpack` first.");
  }

  const port = await reservePort();
  const baseUrl = `http://${appHost}:${port}`;
  const dbPass = randomUUID();
  const authSecret = randomUUID().replaceAll("-", "") + randomUUID().replaceAll("-", "");

  docker(
    "run", "-d", "--rm",
    "--name", containerName,
    "-p", "127.0.0.1::5432",
    "-e", `POSTGRES_PASSWORD=${dbPass}`,
    "postgres:15",
  );
  created = true;
  const dbPort = docker("port", containerName, "5432/tcp").split(":").pop();
  const databaseUrl = `postgresql://postgres:${dbPass}@127.0.0.1:${dbPort}/postgres`;

  const pool = new pg.Pool({ connectionString: databaseUrl, connectionTimeoutMillis: 2000 });
  try {
    for (let i = 0; ; i++) {
      try {
        await pool.query("select 1");
        break;
      } catch (err) {
        if (i >= 59) throw err;
        await delay(500);
      }
    }
    await migrate(drizzle(pool), { migrationsFolder: "src/database/migrations" });
    await seedPresentationDb(pool);
  } finally {
    await pool.end();
  }

  server = spawn(
    process.execPath,
    ["node_modules/next/dist/bin/next", "start", "-H", appHost, "-p", String(port)],
    {
      stdio: "inherit",
      windowsHide: true,
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        APP_BASE_URL: baseUrl,
        NEXT_PUBLIC_APP_URL: baseUrl,
        NEXT_PUBLIC_API_BASE_URL: "",
        AUTH0_DOMAIN: "pres.example.test",
        AUTH0_CLIENT_ID: "pres-client",
        AUTH0_CLIENT_SECRET: "pres-secret",
        AUTH0_SECRET: authSecret,
        GOOGLE_CLIENT_ID: "",
        GOOGLE_CLIENT_SECRET: "",
        SMTP_HOST: "",
        DEFAULT_ADMIN_EMAIL: "",
      },
    },
  );

  for (let i = 0; ; i++) {
    if (server.exitCode !== null) throw new Error("Next.js server exited prematurely.");
    const res = await fetch(`${baseUrl}/api/events`).catch(() => null);
    if (res?.ok) break;
    if (i >= 80) throw new Error("Next.js server did not become ready.");
    await delay(500);
  }

  const sessions = await mintSessions(authSecret);
  const tailwindCss = await buildTailwindOverlayCss();
  console.log(`Compiled Tailwind overlay CSS (${tailwindCss.length} bytes).`);
  const result = await cypress.run({
    configFile: path.resolve("presentation/capture/cypress.config.mjs"),
    config: {
      baseUrl,
      specPattern: "presentation/capture/screenshots.cy.js",
      excludeSpecPattern: [],
      supportFile: false,
      viewportWidth: 1280,
      viewportHeight: 720,
      screenshotsFolder: outDir,
      video: false,
    },
    env: { sessions, tailwindCss },
  });

  if (result.status === "failed" || result.totalFailed > 0) {
    process.exitCode = 1;
  } else {
    const specDir = path.join(outDir, "screenshots.cy.js");
    if (existsSync(specDir)) {
      for (const name of [
        "ui-event-grid.png",
        "ui-event-calendar.png",
        "ui-event-details.png",
        "ui-gcal-sync-modal.png",
        "ui-subscriptions.png",
        "ui-organizer.png",
        "ui-admin.png",
      ]) {
        const src = path.join(specDir, name);
        if (existsSync(src)) copyFileSync(src, path.join(outDir, name));
      }
      rmSync(specDir, { recursive: true, force: true });
    }
  }
} finally {
  if (server && server.exitCode === null) {
    const closed = once(server, "exit");
    server.kill();
    await closed;
  }
  if (created) {
    docker("stop", "-t", "1", containerName);
  }
}

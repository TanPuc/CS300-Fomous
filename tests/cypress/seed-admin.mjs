import { generateSessionCookie } from "@auth0/nextjs-auth0/testing";

const users = [
  {
    email: "admin-primary@example.test",
    fullName: "Primary Admin",
    role: "platform_admin",
    subject: "auth0|admin-primary",
    studentId: "20120001",
    faculty: "Information Technology",
    isActive: true,
  },
  {
    email: "admin-second@example.test",
    fullName: "Secondary Admin",
    role: "platform_admin",
    subject: "auth0|admin-second",
    studentId: "20120002",
    faculty: "Mathematics & Computer Science",
    isActive: true,
  },
  {
    email: "target-student@example.test",
    fullName: "Target Student",
    role: "student",
    subject: "auth0|target-student",
    studentId: "22120099",
    faculty: "Information Technology",
    isActive: true,
  },
  {
    email: "org-user@example.test",
    fullName: "Club Lead",
    role: "club_organizer",
    subject: "auth0|org-user",
    studentId: "22120088",
    faculty: "Physics & Engineering Physics",
    isActive: true,
  },
];

export async function seedAdmin(pool) {
  const baseMs = Date.now() - 3_600_000;
  for (let i = 1; i <= 19; i++) {
    const padded = String(i).padStart(2, "0");
    await pool.query(
      `insert into users (email, full_name, role, student_id, faculty, is_active, created_at)
       values ($1, $2, 'student', $3, 'Chemistry', true, $4)`,
      [
        `seed-${padded}@example.test`,
        `Seeded Student ${padded}`,
        `221201${padded}`,
        new Date(baseMs + i * 1000),
      ],
    );
  }

  for (let i = 0; i < users.length; i++) {
    const u = users[i];
    await pool.query(
      `insert into users (email, full_name, role, auth0_subject, student_id, faculty, is_active, created_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        u.email,
        u.fullName,
        u.role,
        u.subject,
        u.studentId,
        u.faculty,
        u.isActive,
        new Date(baseMs + (100 + (users.length - i)) * 1000),
      ],
    );
  }
}

export async function adminSessions(secret) {
  const nowSec = Math.floor(Date.now() / 1000);
  const tokenSet = {
    accessToken: "admin-fixture",
    expiresAt: nowSec + 3600,
  };
  const identities = {
    admin: {
      sub: "auth0|admin-primary",
      email: "admin-primary@example.test",
      name: "Primary Admin",
      email_verified: true,
    },
    secondAdmin: {
      sub: "auth0|admin-second",
      email: "admin-second@example.test",
      name: "Secondary Admin",
      email_verified: true,
    },
    student: {
      sub: "auth0|target-student",
      email: "target-student@example.test",
      name: "Target Student",
      email_verified: true,
    },
  };

  return Object.fromEntries(
    await Promise.all(
      Object.entries(identities).map(async ([key, user]) => [
        key,
        await generateSessionCookie(
          {
            user,
            tokenSet,
            internal: { sid: `admin-sid-${key}`, createdAt: nowSec - 60 },
          },
          { secret },
        ),
      ]),
    ),
  );
}

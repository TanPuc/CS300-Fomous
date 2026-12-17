import { generateSessionCookie } from "@auth0/nextjs-auth0/testing";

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

export async function seedProfile(pool) {
  await pool.query(
    `insert into users (email, full_name, role, auth0_subject, is_active) values
    ($1, 'Saved Student Name', 'student', null, true),
    ($2, 'Other Account', 'club_organizer', $3, true),
    ('profile-linked@example.test', 'Linked Student', 'student', 'auth0|linked', true),
    ('profile-admin@example.test', 'Administrator', 'platform_admin', null, true),
    ('profile-inactive@example.test', 'Inactive Student', 'student', 'auth0|inactive', false)`,
    [student.email, organizer.email, organizer.sub],
  );

  await pool.query(
    `insert into calendar_connections (user_id, provider_account_id, account_email, access_token, token_expires_at)
    select id, 'google-fixture', 'calendar@example.test', 'private-calendar-token', now() + interval '1 hour'
    from users where email = $1`,
    [organizer.email],
  );
}

export async function profileSessions(secret) {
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

export async function seedCalendar(client) {
  const user = (
    await client.query(
      "insert into users (email,full_name,role) values ('calendar@example.test','Calendar Organizer','platform_admin') returning id",
    )
  ).rows[0].id;
  const club = (
    await client.query(
      "insert into clubs (name,slug,status,verified_at,created_by) values ('Campus Computing','campus-computing','verified',now(),$1) returning id",
      [user],
    )
  ).rows[0].id;
  for (const [slug, name] of [
    ["workshop", "Workshop"],
    ["seminar", "Seminar"],
    ["drl", "ĐRL"],
    ["application", "Application"],
  ]) {
    await client.query("insert into tags (slug,name) values ($1,$2)", [
      slug,
      name,
    ]);
  }
  const registration = "https://example.test/register";
  const fixtures = [
    [
      "robot-lab",
      "Robot Lab",
      "07T09:15",
      "07T10:45",
      ["workshop", "drl"],
      registration,
    ],
    [
      "career-seminar",
      "Career Seminar",
      "07T10:00",
      "07T11:00",
      ["seminar"],
      registration,
      "2000-01-01",
    ],
    ["robot-social", "Robot Social", "07T11:00", "07T12:00", ["workshop"]],
    ["night-lab", "Night Lab", "06T23:30", "07T00:30", ["seminar"]],
    ["english-night", "English Night", "06T23:00", "06T23:45", []],
    ["recruitment", "Recruitment R2", "08T12:00", "08T14:00", ["application"]],
    [
      "hidden-draft",
      "Draft meeting",
      "07T11:00",
      "07T12:00",
      [],
      null,
      null,
      "draft",
    ],
    [
      "removed-event",
      "Removed event",
      "07T11:00",
      "07T12:00",
      [],
      null,
      null,
      "deleted",
    ],
  ];
  for (const [
    slug,
    title,
    start,
    end,
    tags,
    url,
    deadline,
    status,
  ] of fixtures) {
    const row = await client.query(
      `insert into events
      (slug,title,description,created_by,club_id,start_at,end_at,location_name,registration_url,registration_deadline,publication_status,published_at,deleted_at)
      values ($1,$2,'Campus event for students',$3,$4,$5,$6,'Hall A',$7,$8,$9,now(),$10) returning id`,
      [
        slug,
        title,
        user,
        club,
        "2026-12-" + start + "+07:00",
        "2026-12-" + end + "+07:00",
        url ?? null,
        deadline ?? null,
        status === "draft" ? "draft" : "published",
        status === "deleted" ? new Date() : null,
      ],
    );
    await client.query(
      "insert into event_tags (event_id,tag_id) select $1,id from tags where slug = any($2::text[])",
      [row.rows[0].id, tags],
    );
  }
}

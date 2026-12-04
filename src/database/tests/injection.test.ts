import { describe, expect, it } from "vitest";
import {
  createTag,
  createUser,
  findUserByEmail,
  listTags,
  listUsers,
} from "../repositories";
import { createAdmin } from "./helpers";

const PAYLOAD = `' OR 1=1; DROP TABLE users; --`;

describe("parameterized query safety", () => {
  it("treats SQL injection payloads as literal search text", async () => {
    await createUser({
      email: "alice@test.local",
      fullName: "Alice",
      password: "Password123!",
    });
    await createUser({
      email: "bob@test.local",
      fullName: "Bob",
      password: "Password123!",
    });

    const result = await listUsers({ search: PAYLOAD });
    expect(result.total).toBe(0);
    expect(result.items).toEqual([]);

    const users = await listUsers();
    expect(users.total).toBe(2);
  });

  it("does not let LIKE wildcards leak into filters", async () => {
    await createUser({
      email: "alice@test.local",
      fullName: "Alice",
      password: "Password123!",
    });

    expect((await listUsers({ search: "%" })).total).toBe(0);
    expect((await listUsers({ search: "_" })).total).toBe(0);
    expect((await listUsers({ search: "'" })).total).toBe(0);
  });

  it("falls back safely when sort keys or pagination are tampered with", async () => {
    await createUser({
      email: "alice@test.local",
      fullName: "Alice",
      password: "Password123!",
    });
    await createUser({
      email: "bob@test.local",
      fullName: "Bob",
      password: "Password123!",
    });

    const result = await listUsers({
      sortBy: "email; DROP TABLE users" as never,
      sortOrder: "sideways" as never,
      page: 0,
      limit: 1_000_000,
    });
    expect(result.page).toBe(1);
    expect(result.limit).toBe(100);
    expect(result.items).toHaveLength(2);
    expect((await listUsers()).total).toBe(2);
  });

  it("handles injection payloads in unique lookups and tag filters", async () => {
    const admin = await createAdmin();
    await createTag({
      name: "Safe Tag",
      slug: "safe-tag",
      createdBy: admin.id,
    });

    expect(await findUserByEmail(PAYLOAD)).toBeNull();
    expect((await listTags({ search: PAYLOAD })).total).toBe(0);

    const tags = await listTags();
    expect(tags.total).toBe(1);
  });
});

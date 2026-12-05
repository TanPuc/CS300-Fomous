import { describe, expect, it } from "vitest";
import { hashPassword, verifyPassword } from "../auth/password";
import {
  createCalendarConnection,
  createUser,
  findCalendarConnectionById,
  findCalendarConnectionCredentials,
  findUserByEmail,
  findUserCredentialsByEmail,
  listUsers,
  updateUser,
  verifyUserPassword,
} from "../repositories";
import { TEST_PASSWORD } from "./helpers";

describe("password and secret handling", () => {
  it("hashes passwords and verifies them without exposing the hash", async () => {
    const hash = await hashPassword(TEST_PASSWORD);
    expect(hash).not.toBe(TEST_PASSWORD);
    expect(hash.startsWith("$2")).toBe(true);
    expect(await verifyPassword(TEST_PASSWORD, hash)).toBe(true);
    expect(await verifyPassword("wrong-password", hash)).toBe(false);
    expect(await verifyPassword(TEST_PASSWORD, null)).toBe(false);
  });

  it("stores only a hash, omits it from reads, and supports password updates", async () => {
    const user = await createUser({
      email: "secure@test.local",
      fullName: "Secure User",
      password: TEST_PASSWORD,
    });
    expect(user).not.toHaveProperty("passwordHash");

    const credentials = await findUserCredentialsByEmail("secure@test.local");
    expect(credentials?.passwordHash).toBeTruthy();
    expect(credentials?.passwordHash).not.toBe(TEST_PASSWORD);

    expect(await verifyUserPassword("secure@test.local", TEST_PASSWORD)).toBe(
      true,
    );
    expect(await verifyUserPassword("secure@test.local", "wrong")).toBe(false);

    const read = await findUserByEmail("secure@test.local");
    expect(read).not.toHaveProperty("passwordHash");
    expect((await listUsers()).items[0]).not.toHaveProperty("passwordHash");

    await updateUser(user.id, { password: "New-Password-456!" });
    expect(await verifyUserPassword("secure@test.local", TEST_PASSWORD)).toBe(
      false,
    );
    expect(
      await verifyUserPassword("secure@test.local", "New-Password-456!"),
    ).toBe(true);
  });

  it("supports SSO-only users with no password hash", async () => {
    const user = await createUser({
      email: "sso@test.local",
      fullName: "SSO User",
      role: "student",
    });
    expect(user).not.toHaveProperty("passwordHash");
    const credentials = await findUserCredentialsByEmail("sso@test.local");
    expect(credentials?.passwordHash).toBeNull();
    expect(await verifyUserPassword("sso@test.local", TEST_PASSWORD)).toBe(
      false,
    );
  });

  it("never returns calendar OAuth tokens from public reads", async () => {
    const user = await createUser({
      email: "oauth@test.local",
      fullName: "OAuth User",
    });
    const connection = await createCalendarConnection({
      userId: user.id,
      provider: "google",
      providerAccountId: "subject-123",
      accessToken: "access-secret",
      refreshToken: "refresh-secret",
      syncToken: "sync-secret",
      tokenExpiresAt: new Date(Date.now() + 3_600_000),
    });

    expect(connection).not.toHaveProperty("accessToken");
    expect(connection).not.toHaveProperty("refreshToken");
    expect(connection).not.toHaveProperty("syncToken");

    const read = await findCalendarConnectionById(connection.id);
    expect(read).not.toHaveProperty("accessToken");
    expect(read).not.toHaveProperty("refreshToken");
    expect(read).not.toHaveProperty("syncToken");

    const credentials = await findCalendarConnectionCredentials(connection.id);
    expect(credentials).toMatchObject({
      accessToken: "access-secret",
      refreshToken: "refresh-secret",
      syncToken: "sync-secret",
    });
  });
});

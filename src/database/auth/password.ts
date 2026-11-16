import bcrypt from "bcryptjs";

/** Cost factor used for all new password hashes. */
export const PASSWORD_HASH_ROUNDS = 12;

/**
 * Hash a plaintext password with bcrypt. Passwords are stored only as hashes;
 * the plaintext value must never reach the database.
 */
export async function hashPassword(password: string): Promise<string> {
  if (!password) {
    throw new Error("Password must not be empty");
  }
  return bcrypt.hash(password, PASSWORD_HASH_ROUNDS);
}

/** Verify a plaintext password against a stored bcrypt hash. */
export async function verifyPassword(
  password: string,
  passwordHash: string | null | undefined,
): Promise<boolean> {
  if (!passwordHash || !password) {
    return false;
  }
  return bcrypt.compare(password, passwordHash);
}

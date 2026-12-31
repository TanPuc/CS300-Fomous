import sharp from "sharp";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { FACULTIES } from "@/lib/profile";
import { saveProfile } from "./actions";

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  updateOwnProfile: vi.fn(),
  revalidatePath: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/current-user", () => ({ getAuthContext: mocks.getAuthContext }));
vi.mock("@/database", () => ({ updateOwnProfile: mocks.updateOwnProfile }));
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidatePath }));

const makeForm = (fields: Record<string, string> = {}) => {
  const form = new FormData();
  for (const [name, value] of Object.entries({ fullName: " Alex Student ", studentId: " 1234 ", ...fields })) form.set(name, value);
  return form;
};

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAuthContext.mockResolvedValue({ status: "active", identity: { sub: "auth0|student" } });
  mocks.updateOwnProfile.mockResolvedValue({ id: "student" });
});

afterEach(() => vi.restoreAllMocks());

describe("saveProfile", () => {
  it.each([
    ["guest", "Sign in again to save your profile."],
    ["suspended", "Your account has been suspended."],
    ["revoked", "Your session has expired. Sign in again to save your profile."],
    ["denied", "Your sign-in cannot update this profile."],
  ])("returns the appropriate message for a %s session", async (status, message) => {
    mocks.getAuthContext.mockResolvedValue({ status });
    await expect(saveProfile({}, makeForm())).resolves.toEqual({ message });
    expect(mocks.updateOwnProfile).not.toHaveBeenCalled();
  });

  it("reports field errors before attempting to decode an uploaded image", async () => {
    const form = makeForm({ fullName: " ", studentId: "1".repeat(51), faculty: "Unknown Faculty" });
    form.set("avatar", new File(["invalid png"], "avatar.png", { type: "image/png" }));
    await expect(saveProfile({}, form)).resolves.toEqual({
      errors: { fullName: "Enter your name.", studentId: "Student ID must be 50 characters or fewer.", faculty: "Choose a faculty from the list." },
    });
    expect(mocks.updateOwnProfile).not.toHaveBeenCalled();
  });

  it.each([
    { mime: "text/plain", message: "Choose a JPEG, PNG, or WebP image up to 750 KiB." },
    { mime: "image/png", message: "This image could not be opened. Choose another JPEG, PNG, or WebP." },
  ])("rejects a bad $mime avatar", async ({ mime, message }) => {
    const form = makeForm();
    form.set("avatar", new File(["invalid bytes"], "avatar.png", { type: mime }));
    await expect(saveProfile({}, form)).resolves.toEqual({ errors: { avatar: message } });
    expect(mocks.updateOwnProfile).not.toHaveBeenCalled();
  });

  it("omits an unsubmitted legacy faculty, and accepts an explicit new faculty with a normalized avatar", async () => {
    await expect(saveProfile({}, makeForm())).resolves.toEqual({ saved: true, message: "Profile saved." });
    expect(mocks.updateOwnProfile).toHaveBeenLastCalledWith("auth0|student", { fullName: "Alex Student", studentId: "1234" });
    const png = await sharp({ create: { width: 50, height: 40, channels: 3, background: "#014479" } }).png().toBuffer();
    const form = makeForm({ faculty: FACULTIES[1], studentId: " " });
    form.set("avatar", new File([new Uint8Array(png)], "avatar.png", { type: "image/png" }));
    await expect(saveProfile({}, form)).resolves.toMatchObject({ saved: true });
    const saved = mocks.updateOwnProfile.mock.lastCall?.[1];
    expect(saved).toMatchObject({ fullName: "Alex Student", studentId: null, faculty: FACULTIES[1] });
    expect(await sharp(saved.profileAvatar).metadata()).toMatchObject({ width: 256, height: 256, format: "webp" });
    expect(mocks.revalidatePath).toHaveBeenLastCalledWith("/profile");
  });

  it("reports an unsuccessful write without revalidating the profile", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.updateOwnProfile.mockResolvedValueOnce(null).mockRejectedValueOnce(new Error("Storage unavailable"));
    await expect(saveProfile({}, makeForm())).resolves.toEqual({ message: "Your sign-in cannot update this profile." });
    await expect(saveProfile({}, makeForm())).resolves.toEqual({ message: "Unable to save your profile right now. Try again." });
    expect(mocks.revalidatePath).not.toHaveBeenCalled();
  });
});

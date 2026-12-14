"use server";

import sharp from "sharp";
import { revalidatePath } from "next/cache";
import { updateOwnProfile } from "@/database";
import { getAuthContext } from "@/lib/current-user";
import {
  AVATAR_MAX_BYTES,
  AVATAR_TYPES,
  isFaculty,
  PROFILE_FIELDS,
  type ProfileSaveState,
} from "@/lib/profile";

async function resizeAvatar(file: File) {
  const image = sharp(Buffer.from(await file.arrayBuffer()), {
    limitInputPixels: 25_000_000,
  });
  const { format } = await image.metadata();
  if (!format || !["jpeg", "png", "webp"].includes(format))
    throw new Error("Unsupported avatar image");
  return image
    .autoOrient()
    .resize(256, 256, { fit: "cover" })
    .webp({ quality: 82 })
    .toBuffer();
}

export async function saveProfile(
  _previous: ProfileSaveState,
  data: FormData,
): Promise<ProfileSaveState> {
  const context = await getAuthContext();
  if (context.status === "guest")
    return { message: "Sign in again to save your profile." };
  if (context.status === "suspended")
    return { message: "Your account has been suspended." };
  if (context.status === "revoked")
    return { message: "Your session has expired. Sign in again to save your profile." };
  if (context.status !== "active")
    return { message: "Your sign-in cannot update this profile." };

  const fields = { fullName: "", studentId: "" };
  const errors: NonNullable<ProfileSaveState["errors"]> = {};
  for (const { key, label, max } of PROFILE_FIELDS) {
    const value = data.get(key);
    fields[key] = typeof value === "string" ? value.trim() : "";
    if (fields[key].length > max)
      errors[key] = `${label} must be ${max} characters or fewer.`;
  }
  if (!fields.fullName) errors.fullName = "Enter your name.";
  const faculty = data.get("faculty");
  if (
    faculty !== null &&
    faculty !== "" &&
    (typeof faculty !== "string" || !isFaculty(faculty))
  ) {
    errors.faculty = "Choose a faculty from the list.";
  }

  let profileAvatar: Buffer | undefined;
  const avatar = data.get("avatar");
  if (avatar instanceof File && avatar.size > 0) {
    if (avatar.size > AVATAR_MAX_BYTES || !AVATAR_TYPES.includes(avatar.type)) {
      errors.avatar = "Choose a JPEG, PNG, or WebP image up to 750 KiB.";
    } else if (!Object.keys(errors).length) {
      try {
        profileAvatar = await resizeAvatar(avatar);
      } catch {
        errors.avatar =
          "This image could not be opened. Choose another JPEG, PNG, or WebP.";
      }
    }
  }

  if (Object.keys(errors).length) return { errors };

  try {
    const profile = await updateOwnProfile(context.identity.sub, {
      fullName: fields.fullName,
      studentId: fields.studentId || null,
      ...(typeof faculty === "string" && { faculty: faculty || null }),
      ...(profileAvatar && { profileAvatar }),
    });
    if (!profile)
      return { message: "Your sign-in cannot update this profile." };
  } catch (error) {
    console.error(
      "Profile save failed",
      error instanceof Error ? error.name : "Unknown error",
    );
    return { message: "Unable to save your profile right now. Try again." };
  }
  revalidatePath("/profile");
  return { saved: true, message: "Profile saved." };
}

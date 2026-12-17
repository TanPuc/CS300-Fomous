export const AVATAR_MAX_BYTES = 750 * 1024;
export const AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const PROFILE_AVATAR_UPDATED = "fomous:profile-avatar-updated";

export function getSignInPicture(picture?: string) {
  if (!picture || !URL.canParse(picture)) return undefined;
  const url = new URL(picture);
  if (url.protocol === "https:" && !url.username && !url.password)
    return url.href;
}

export const PROFILE_FIELDS = [
  { key: "fullName", label: "Name", max: 100 },
  { key: "studentId", label: "Student ID", max: 50 },
] as const;

export const FACULTIES = [
  "Faculty of Mathematics and Computer Science",
  "Faculty of Information Technology",
  "Faculty of Physics and Engineering Physics",
  "Faculty of Electronics and Telecommunications",
  "Faculty of Chemistry",
  "Faculty of Biology and Biotechnology",
  "Faculty of Geology",
  "Faculty of Environment",
  "Faculty of Materials Science and Technology",
  "Faculty of Interdisciplinary Science",
] as const;

export function isFaculty(value: string) {
  return FACULTIES.some((faculty) => faculty === value);
}

export type ProfileField = (typeof PROFILE_FIELDS)[number]["key"] | "faculty";
export type ProfileSaveState = {
  message?: string;
  saved?: boolean;
  errors?: Partial<Record<ProfileField | "avatar", string>>;
};

"use client";

import Image from "next/image";
import {
  startTransition,
  useActionState,
  useEffect,
  useRef,
  useState,
} from "react";
import { saveProfile } from "@/app/profile/actions";
import {
  AVATAR_MAX_BYTES,
  AVATAR_TYPES,
  FACULTIES,
  isFaculty,
  PROFILE_AVATAR_UPDATED,
  PROFILE_FIELDS,
  type ProfileField,
  type ProfileSaveState,
} from "@/lib/profile";
import styles from "./Profile.module.css";

type Props = {
  fields: Record<ProfileField, string>;
  email: string;
  hasAvatar: boolean;
  picture?: string;
};

export default function ProfileForm({
  fields,
  email,
  hasAvatar,
  picture,
}: Props) {
  const [values, setValues] = useState(fields);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState<string>();
  const [fileError, setFileError] = useState("");
  const [brokenPicture, setBrokenPicture] = useState(false);
  const [avatarRevision, setAvatarRevision] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (preview) return () => URL.revokeObjectURL(preview);
  }, [preview]);

  const [state, submit, pending] = useActionState(
    async (previous: ProfileSaveState, data: FormData) => {
      if (fileError) return { errors: { avatar: fileError } };
      if (file) data.set("avatar", file);
      const result = await saveProfile(previous, data);
      if (file && result.saved) {
        setAvatarRevision((revision) => revision + 1);
        window.dispatchEvent(new Event(PROFILE_AVATAR_UPDATED));
        setFile(undefined);
        setPreview(undefined);
      }
      return result;
    },
    {},
  );

  const avatar =
    (file && preview) ||
    (hasAvatar || avatarRevision
      ? `/api/profile/avatar?v=${avatarRevision}`
      : !brokenPicture && picture);
  const initials = (values.fullName.trim() || email)
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0]?.toUpperCase() ?? "")
    .join("");
  const avatarError = fileError || state.errors?.avatar;
  // A disabled selected option is omitted on submit, preserving older values
  // when someone saves other profile fields.
  const legacyFaculty =
    fields.faculty && !isFaculty(fields.faculty) ? fields.faculty : null;

  return (
    <form
      className={styles.card}
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        if (pending) return;
        const data = new FormData(event.currentTarget);
        // Submit explicitly so React doesn't reset the select after the action.
        startTransition(() => submit(data));
      }}
      aria-labelledby="profile-fields"
    >
      <h2 id="profile-fields">Profile</h2>
      <fieldset className={styles.formLayout} disabled={pending}>
        <div className={styles.photo}>
          {avatar ? (
            <Image
              className={styles.avatar}
              src={avatar}
              width={96}
              height={96}
              unoptimized
              alt="Profile avatar"
              onError={() => {
                if (avatar === picture) setBrokenPicture(true);
              }}
            />
          ) : (
            <span className={styles.avatar} aria-hidden="true">
              {initials}
            </span>
          )}
          <input
            ref={input}
            type="file"
            accept={AVATAR_TYPES.join(",")}
            aria-label="Profile avatar"
            hidden
            onChange={(event) => {
              const selected = event.currentTarget.files?.[0];
              if (!selected) return;
              if (
                !AVATAR_TYPES.includes(selected.type) ||
                selected.size > AVATAR_MAX_BYTES
              ) {
                setFile(undefined);
                setPreview(undefined);
                setFileError(
                  "Choose a JPEG, PNG, or WebP image up to 750 KiB.",
                );
              } else {
                setPreview(URL.createObjectURL(selected));
                setFile(selected);
                setFileError("");
              }
              event.currentTarget.value = "";
            }}
          />
          <button
            type="button"
            className={styles.button}
            aria-label="Change avatar"
            aria-describedby={avatarError ? "avatar-error" : undefined}
            onClick={() => input.current?.click()}
          >
            Change
          </button>
          {avatarError && (
            <p id="avatar-error" className={styles.error} role="alert">
              {avatarError}
            </p>
          )}
        </div>
        <div className={styles.fields}>
          {PROFILE_FIELDS.map(({ key, label, max }) => (
            <div className={styles.field} key={key}>
              <label htmlFor={key}>{label}</label>
              <input
                id={key}
                name={key}
                value={values[key]}
                maxLength={max}
                required={key === "fullName"}
                aria-invalid={state.errors?.[key] ? true : undefined}
                aria-describedby={
                  state.errors?.[key] ? key + "-error" : undefined
                }
                onChange={(event) =>
                  setValues({ ...values, [key]: event.currentTarget.value })
                }
              />
              {state.errors?.[key] && (
                <p id={key + "-error"} className={styles.error}>
                  {state.errors[key]}
                </p>
              )}
            </div>
          ))}
          <div className={styles.field}>
            <label htmlFor="faculty">Faculty</label>
            <select
              id="faculty"
              name="faculty"
              value={values.faculty}
              title={values.faculty || undefined}
              aria-invalid={state.errors?.faculty ? true : undefined}
              aria-describedby={
                state.errors?.faculty ? "faculty-error" : undefined
              }
              onChange={(event) =>
                setValues({ ...values, faculty: event.currentTarget.value })
              }
            >
              <option value="">No faculty selected</option>
              {legacyFaculty && (
                <option value={legacyFaculty} disabled>
                  {legacyFaculty} (previous selection)
                </option>
              )}
              {FACULTIES.map((faculty) => (
                <option key={faculty} value={faculty}>
                  {faculty}
                </option>
              ))}
            </select>
            {state.errors?.faculty && (
              <p id="faculty-error" className={styles.error}>
                {state.errors.faculty}
              </p>
            )}
          </div>
          <div className={styles.field}>
            <label htmlFor="profile-email">
              Email (from your sign-in, read-only)
            </label>
            <input id="profile-email" value={email} readOnly />
          </div>
        </div>
      </fieldset>
      <div className={styles.formFooter}>
        {state.message && (
          <p
            role={state.saved ? "status" : "alert"}
            className={state.saved ? styles.success : styles.error}
          >
            {state.message}
          </p>
        )}
        <button
          type="submit"
          className={`${styles.button} ${styles.primary}`}
          disabled={pending}
        >
          {pending ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}

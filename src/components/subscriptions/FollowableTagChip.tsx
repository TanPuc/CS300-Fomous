"use client";

import Link from "next/link";
import type { EventTagDto } from "@/lib/events/types";
import { CheckIcon, PlusIcon } from "./Icons";
import styles from "./FollowableTagChip.module.css";

interface FollowableTagChipProps {
  tag: Pick<EventTagDto, "id" | "name" | "slug"> & { color?: string | null };
  label?: string;
  tone?: "neutral" | "drl";
  isFollowed: boolean;
  isPending?: boolean;
  onToggleFollow: (tag: Pick<EventTagDto, "id" | "name" | "slug">) => void;
}

export function FollowableTagChip({
  tag,
  label,
  tone = tag.slug === "drl" ? "drl" : "neutral",
  isFollowed,
  isPending = false,
  onToggleFollow,
}: FollowableTagChipProps) {
  const displayLabel = label ?? tag.name;

  return (
    <span
      className={[
        styles.chip,
        tone === "drl" ? styles.drl : styles.neutral,
        isFollowed ? styles.followed : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <Link
        href={`/events?tag=${encodeURIComponent(tag.slug)}`}
        className={styles.link}
        onClick={(event) => event.stopPropagation()}
        title={`Filter events by ${tag.name}`}
      >
        {tone !== "drl" && tag.color && (
          <span
            className={styles.colorSwatch}
            style={{ backgroundColor: tag.color }}
            aria-hidden="true"
          />
        )}
        <span>{displayLabel}</span>
      </Link>
      <button
        type="button"
        className={styles.toggle}
        aria-pressed={isFollowed}
        aria-label={
          isFollowed
            ? `Unfollow ${tag.name} tag`
            : `Follow ${tag.name} tag`
        }
        title={isFollowed ? `Following ${tag.name}` : `Follow ${tag.name}`}
        disabled={isPending}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          onToggleFollow(tag);
        }}
      >
        {isFollowed ? <CheckIcon size={11} /> : <PlusIcon size={11} />}
      </button>
    </span>
  );
}

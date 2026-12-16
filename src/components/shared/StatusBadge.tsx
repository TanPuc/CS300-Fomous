import styles from "./EventPrimitives.module.css";

type StatusTone = "upcoming" | "happening" | "past" | "cancelled" | "draft" | "neutral";

type StatusBadgeProps = {
  children: string;
  tone?: StatusTone;
  shape?: "label" | "pill";
};

export function StatusBadge({
  children,
  tone = "neutral",
  shape = "pill",
}: StatusBadgeProps) {
  const toneClass = {
    upcoming: styles.upcoming,
    happening: styles.happening,
    past: styles.past,
    cancelled: styles.cancelled,
    draft: styles.draft,
    neutral: styles.neutral,
  }[tone];

  return (
    <span className={[styles.statusBadge, toneClass, shape === "label" ? styles.labelShape : ""].filter(Boolean).join(" ")}>
      {children}
    </span>
  );
}

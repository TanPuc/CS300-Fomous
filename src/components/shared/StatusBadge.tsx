import styles from "./EventPrimitives.module.css";

type StatusTone = "upcoming" | "happening" | "past" | "neutral";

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
    neutral: styles.neutral,
  }[tone];

  return (
    <span className={[styles.statusBadge, toneClass, shape === "label" ? styles.labelShape : ""].filter(Boolean).join(" ")}>
      {children}
    </span>
  );
}

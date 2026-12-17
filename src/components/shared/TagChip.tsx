import styles from "./EventPrimitives.module.css";

type TagChipProps = {
  children: string;
  tone?: "neutral" | "drl";
};

export function TagChip({ children, tone = "neutral" }: TagChipProps) {
  return (
    <span className={[styles.tagChip, tone === "drl" ? styles.drl : ""].filter(Boolean).join(" ")}>
      {children}
    </span>
  );
}

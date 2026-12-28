import styles from "./ClearFiltersButton.module.css";

type ClearFiltersButtonProps = {
  onClick: () => void;
  className?: string;
};

export default function ClearFiltersButton({ onClick, className }: ClearFiltersButtonProps) {
  return (
    <button
      type="button"
      className={className ? `${styles.button} ${className}` : styles.button}
      onClick={onClick}
    >
      Clear filters
    </button>
  );
}

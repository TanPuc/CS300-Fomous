import Image from "next/image";
import logo from "../../../public/fomous_logo_1280.png";
import styles from "./FomousWordmark.module.css";

export default function FomousWordmark({ size }: { size?: number }) {
  return (
    <span className={styles.wordmark}>
      {size !== undefined && (
        <Image src={logo} width={size} height={size} alt="" loading="eager" />
      )}
      <span>
        Fomo<span className={styles.accent}>us</span>
      </span>
    </span>
  );
}

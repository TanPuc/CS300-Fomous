import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "./globals.css";
import styles from "./layout.module.css";

export const metadata: Metadata = {
  title: "Fomous | HCMUS campus events",
  description: "Discover HCMUS campus events, clubs, seminars, and workshops.",
  icons: {
    apple: {
      url: "/fomous-icons/apple-touch-icon.png",
      sizes: "180x180",
      type: "image/png",
    },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <a className={styles.skipLink} href="#main-content">Skip to main content</a>
        {children}
        {process.env.VERCEL === "1" && <Analytics />}
      </body>
    </html>
  );
}

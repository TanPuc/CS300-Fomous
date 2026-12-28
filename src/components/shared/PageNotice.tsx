import Link from "next/link";
import type { ReactNode } from "react";
import SiteFooter from "./SiteFooter";
import TopNavbar from "./TopNavbar";

type NoticeLink = { href: string; label: string };

type PageNoticeProps = {
  title: string;
  children: ReactNode;
  primary: NoticeLink | { label: string; onClick: () => void };
  secondary?: NoticeLink;
  showNavigation?: boolean;
  alert?: boolean;
};

const control = "inline-flex min-h-11 items-center justify-center rounded-lg px-4 py-2 text-center text-sm font-bold";
const primaryStyle = `${control} bg-[var(--fomous-blue)] text-white hover:bg-[var(--fomous-blue-hover)]`;

export default function PageNotice({
  title,
  children,
  primary,
  secondary,
  showNavigation = true,
  alert = false,
}: PageNoticeProps) {
  return (
    <div className="flex min-h-dvh flex-col bg-slate-50">
      {showNavigation && <TopNavbar />}
      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-2xl flex-1 px-4 py-8 sm:px-6 sm:py-14">
        <section className="rounded-xl border border-slate-200 bg-white p-6 sm:p-8" aria-labelledby="notice-title">
          <div role={alert ? "alert" : undefined}>
            <h1 id="notice-title" className="text-2xl font-bold tracking-tight">{title}</h1>
            <div className="mt-3 space-y-2 text-sm leading-relaxed text-slate-700">{children}</div>
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            {"href" in primary ? (
              <Link href={primary.href} className={primaryStyle}>{primary.label}</Link>
            ) : (
              <button type="button" onClick={primary.onClick} className={primaryStyle}>
                {primary.label}
              </button>
            )}
            {secondary && (
              <Link
                href={secondary.href}
                className={`${control} border border-slate-300 bg-white hover:bg-slate-50`}
              >
                {secondary.label}
              </Link>
            )}
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

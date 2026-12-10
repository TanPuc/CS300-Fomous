import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";

export const metadata: Metadata = {
  title: "Session expired | Fomous",
  description: "Your Fomous session was invalidated after an account status update.",
};

export default function SessionExpiredPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#fafafa] text-[#1f2328]">
      <TopNavbar role="guest" />
      <main className="mx-auto flex w-full max-w-2xl flex-1 items-center px-6 py-12">
        <section
          role="alert"
          aria-labelledby="session-expired-heading"
          className="w-full rounded-xl border border-[#d8dce2] bg-white p-8 shadow-xs"
        >
          <span className="inline-block rounded bg-[#eef3fa] px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-[#003f88]">
            Fresh sign-in required
          </span>
          <h1
            id="session-expired-heading"
            className="mt-4 text-2xl font-bold tracking-tight text-[#1f2328]"
          >
            Your session is no longer valid
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#404852]">
            Your account access status was updated since this session was
            created, so you have been signed out for security. Please sign in
            again to continue using authenticated features.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a
              href="/auth/login?returnTo=%2Fevents"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#003f88] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#00326d]"
            >
              Sign in again
            </a>
            <Link
              href="/events"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#adb5c1] bg-white px-5 py-2.5 text-sm font-bold text-[#1f2328] transition hover:bg-[#f4f5f7]"
            >
              Browse public events
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

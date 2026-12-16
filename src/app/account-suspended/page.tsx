import type { Metadata } from "next";
import Link from "next/link";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";

export const metadata: Metadata = {
  title: "Account suspended | Fomous",
  description: "Your Fomous account is currently suspended.",
};

export default function AccountSuspendedPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#fafafa] text-[#1f2328]">
      <TopNavbar role="guest" />
      <main className="mx-auto flex w-full max-w-2xl flex-1 items-center px-6 py-12">
        <section
          role="alert"
          aria-labelledby="suspended-heading"
          className="w-full rounded-xl border border-[#d8dce2] bg-white p-8 shadow-xs"
        >
          <span className="inline-block rounded bg-[#fdecea] px-2.5 py-1 text-xs font-bold uppercase tracking-wide text-[#a5271c]">
            Access suspended
          </span>
          <h1
            id="suspended-heading"
            className="mt-4 text-2xl font-bold tracking-tight text-[#1f2328]"
          >
            Your account has been suspended
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[#404852]">
            An administrator has suspended access for this account, and your
            active session has been signed out. Public campus event listings
            remain available without signing in.
          </p>
          <p className="mt-2 text-sm leading-relaxed text-[#505965]">
            If you believe this was a mistake or your access has been restored,
            contact a platform administrator or try signing in again later.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/events"
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-[#003f88] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#00326d]"
            >
              Browse public events
            </Link>
            <Link
              href="/"
              className="inline-flex min-h-11 items-center justify-center rounded-lg border border-[#adb5c1] bg-white px-5 py-2.5 text-sm font-bold text-[#1f2328] transition hover:bg-[#f4f5f7]"
            >
              Back to sign in
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}

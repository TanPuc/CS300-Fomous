import Link from "next/link";

export default function Forbidden() {
  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12">
      <h1 className="text-3xl font-bold">403 Forbidden</h1>
      <p role="alert" className="mt-3">
        Your account does not have access to this page.
      </p>
      <Link className="mt-6 inline-block underline" href="/events">
        Back to events
      </Link>
    </main>
  );
}

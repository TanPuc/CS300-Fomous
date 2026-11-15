import Link from "next/link";

type LoginCardProps = {
  email?: string;
};

export default function LoginCard({ email }: LoginCardProps) {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm rounded-lg border border-black/10 bg-white p-8 text-center dark:border-white/15 dark:bg-zinc-900">
        <h1 className="text-2xl font-semibold tracking-tight">Fomous</h1>
        <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400">
          {email ? `Signed in as ${email}` : "Sign in to continue."}
        </p>

        {email ? (
          <Link
            href="/dashboard"
            className="mt-6 flex h-10 w-full items-center justify-center rounded-md bg-foreground px-4 text-sm font-medium text-background transition-opacity hover:opacity-90"
          >
            Go to dashboard
          </Link>
        ) : (
          <a
            href="/auth/login"
            className="mt-6 flex h-10 w-full items-center justify-center rounded-md bg-foreground px-4 text-sm font-medium text-background transition-opacity hover:opacity-90"
          >
            Log in
          </a>
        )}
      </div>
    </main>
  );
}

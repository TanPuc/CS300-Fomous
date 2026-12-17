type DashboardCardProps = {
  name?: string;
  email?: string;
};

export default function DashboardCard({ name, email }: DashboardCardProps) {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <div className="w-full max-w-sm rounded-lg border border-black/10 bg-white p-8 dark:border-white/15 dark:bg-zinc-900">
        <h1 className="text-xl font-semibold tracking-tight">Dashboard</h1>

        <dl className="mt-6 space-y-3 text-sm">
          <div>
            <dt className="text-zinc-500">Name</dt>
            <dd className="mt-0.5">{name}</dd>
          </div>
          <div>
            <dt className="text-zinc-500">Email</dt>
            <dd className="mt-0.5">{email}</dd>
          </div>
        </dl>

        <a
          href="/auth/logout"
          className="mt-6 flex h-10 w-full items-center justify-center rounded-md bg-[#b42318] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#911c13]"
        >
          Sign out
        </a>
      </div>
    </main>
  );
}

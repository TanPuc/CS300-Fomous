import { spawnSync } from "node:child_process";

if (process.argv.length > 2) {
  console.error("Run pnpm test:e2e for the full matrix. To select a spec, use the isolated runner with --spec or run Cypress directly.");
  process.exit(1);
}

const options = {
  env: {
    ...process.env,
    NEXT_PUBLIC_API_BASE_URL: "",
    SMTP_HOST: "",
  },
  stdio: "inherit",
  windowsHide: true,
};
const build = spawnSync(
  process.execPath,
  ["node_modules/next/dist/bin/next", "build", "--webpack"],
  options,
);
if (build.status !== 0) {
  if (build.error) console.error(build.error);
  process.exit(build.status ?? 1);
}

const suites = [
  { name: "calendar", args: [] },
  { name: "grid", args: ["--grid"] },
  { name: "profile", args: ["--profile"] },
  { name: "admin", args: ["--admin"] },
  { name: "system", args: ["--system", "--build"] },
];

const failed = [];
for (const { name, args } of suites) {
  console.log(`\nRunning E2E suite: ${name}`);
  const result = spawnSync(process.execPath, ["tests/cypress/run-calendar.mjs", ...args], options);
  if (result.status !== 0) {
    if (result.error) console.error(result.error);
    failed.push(name);
  }
}

if (failed.length) {
  console.error(`Failed E2E suites: ${failed.join(", ")}`);
  process.exitCode = 1;
} else {
  console.log("All five E2E suites passed.");
}

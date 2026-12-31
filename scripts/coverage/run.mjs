import { spawnSync } from "node:child_process";
import { existsSync, globSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import libCoverage from "istanbul-lib-coverage";
import libReport from "istanbul-lib-report";
import reports from "istanbul-reports";
import instrument from "./instrument.cjs";

const mode = process.argv[2];
if (mode !== "unit" && mode !== "system") throw new Error("Expected unit or system coverage mode.");

const outputRoot = path.resolve("coverage", mode);
mkdirSync(outputRoot, { recursive: true });
const output = mkdtempSync(path.join(outputRoot, "run-"));
const tsOutput = path.join(output, "typescript");
const pythonOutput = path.join(output, "python");
mkdirSync(pythonOutput);
const python = process.env.FOMOUS_COVERAGE_PYTHON || "python";
const pipeline = path.resolve("pipeline");
const pythonEnv = { COVERAGE_FILE: path.join(pythonOutput, ".coverage") };

function run(command, args, { cwd, env } = {}) {
  const result = spawnSync(command, args, { cwd, env: { ...process.env, ...env }, stdio: "inherit" });
  if (result.error) console.error(result.error.message);
  return result.status === 0;
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

let typescriptPassed;
let pythonPassed;
if (mode === "unit") {
  typescriptPassed = run(process.execPath, [
    "node_modules/vitest/vitest.mjs", "run", "--config", "vitest.unit.config.mts",
    "--coverage", `--coverage.reportsDirectory=${tsOutput}`,
  ]);
  pythonPassed = run(python, ["-m", "coverage", "run", "-m", "pytest"], { cwd: pipeline, env: pythonEnv });
} else {
  const rawDir = path.join(output, "cypress");
  mkdirSync(rawDir);
  typescriptPassed = run(process.execPath, ["tests/cypress/run-all.mjs"], {
    env: { FOMOUS_SYSTEM_COVERAGE: "1", FOMOUS_CYPRESS_COVERAGE_DIR: rawDir },
  });
  const snapshots = globSync("*.json", { cwd: rawDir });
  if (snapshots.length) {
    const coverageMap = libCoverage.createCoverageMap({});
    for (const file of snapshots) coverageMap.merge(readJson(path.join(rawDir, file)));
    // Include zero-execution files in the system denominator, including code outside the Next bundle.
    for (const relative of globSync("src/**/*.{ts,tsx}", {
      exclude: ["**/*.unit.test.{ts,tsx}", "**/*.d.ts", "src/database/tests/**"],
    })) {
      const file = path.resolve(relative);
      if (!coverageMap.files().includes(file)) {
        const { coverage } = instrument(readFileSync(file, "utf8"), file);
        coverageMap.addFileCoverage(coverage);
      }
    }
    const context = libReport.createContext({ dir: tsOutput, coverageMap });
    for (const reporter of ["text-summary", "json-summary", "html"]) reports.create(reporter).execute(context);
  }
  if (snapshots.length !== 10) {
    console.error(`Expected ten Cypress coverage snapshots (browser and server for each suite), found ${snapshots.length}.`);
    typescriptPassed = false;
  }
  pythonPassed = run(process.execPath, ["tests/cypress/run-pipeline-system.mjs"], {
    env: { ...pythonEnv, FOMOUS_PIPELINE_SYSTEM_COVERAGE: "1", FOMOUS_PIPELINE_TEST_PYTHON: python },
  });
}

let pythonSummary;
if (globSync(".coverage.*", { cwd: pythonOutput }).length) {
  const jsonFile = path.join(pythonOutput, "coverage.json");
  const options = { cwd: pipeline, env: pythonEnv };
  if (run(python, ["-m", "coverage", "combine"], options) &&
      run(python, ["-m", "coverage", "json", "-o", jsonFile], options)) {
    run(python, ["-m", "coverage", "html", "-d", path.join(pythonOutput, "html")], options);
    const { totals, files } = readJson(jsonFile);
    const functions = Object.values(files).flatMap(({ functions }) =>
      Object.entries(functions).filter(([name, data]) => name && data.summary.num_statements > 0));
    pythonSummary = {
      statements: { covered: totals.covered_lines, total: totals.num_statements },
      functions: { covered: functions.filter(([, data]) => data.executed_lines.length > 0).length, total: functions.length },
      branches: { covered: totals.covered_branches, total: totals.num_branches },
    };
  }
}

const tsSummaryFile = path.join(tsOutput, "coverage-summary.json");
const typescriptSummary = existsSync(tsSummaryFile) ? readJson(tsSummaryFile).total : undefined;
const metrics = ["statements", "functions", "branches"];
const summarize = (data) => data && Object.fromEntries(metrics.map((metric) => {
  const { covered, total } = data[metric];
  return [metric, { covered, total, percent: total ? Number((100 * covered / total).toFixed(2)) : null }];
}));
const combined = typescriptSummary && pythonSummary && Object.fromEntries(metrics.map((metric) => [metric, {
  covered: typescriptSummary[metric].covered + pythonSummary[metric].covered,
  total: typescriptSummary[metric].total + pythonSummary[metric].total,
}]));
const complete = Boolean(typescriptPassed && pythonPassed && combined);
const meetsStatementTarget = complete && combined.statements.covered * 100 >= combined.statements.total * 80;
const summary = {
  mode, complete,
  typescript: { testsPassed: typescriptPassed, coverage: summarize(typescriptSummary) ?? null },
  python: { testsPassed: pythonPassed, coverage: summarize(pythonSummary) ?? null },
  combined: complete ? summarize(combined) : null,
  meets80PercentStatementTarget: complete ? meetsStatementTarget : null,
};
writeFileSync(path.join(output, "summary.json"), JSON.stringify(summary, null, 2) + "\n");
console.log(JSON.stringify(summary, null, 2));
console.log(`Coverage artifacts: ${path.relative(process.cwd(), output)}`);
if (!complete) process.exitCode = 1;

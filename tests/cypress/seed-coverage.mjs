import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { compileFunction } from "node:vm";
import ts from "typescript";
import instrument from "../../scripts/coverage/instrument.cjs";

const seed = new URL("../../src/database/seed/seed.ts", import.meta.url);
const file = fileURLToPath(seed);
const { code } = instrument(readFileSync(file, "utf8"), file);
const { outputText } = ts.transpileModule(code, {
  fileName: file,
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
});

process.on("exit", () => {
  const output = process.env.FOMOUS_SEED_COVERAGE_FILE;
  if (output) writeFileSync(output, JSON.stringify(globalThis.__coverage__ ?? {}));
});

const compiledSeed = compileFunction(outputText, ["exports", "require", "module", "__filename", "__dirname"], { filename: file });
const seedModule = { exports: {} };
compiledSeed(seedModule.exports, createRequire(seed), seedModule, file, dirname(file));

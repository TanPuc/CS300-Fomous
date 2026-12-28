import "server-only";

import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import {
  createFeedFetchCheckpoint,
  createFeedFetchRun,
  failFeedFetchRun,
  findActiveFeedFetchRunBySite,
  findFeedFetchCheckpointById,
  findFeedFetchCheckpointByTime,
  findFeedFetchRunById,
  hardDeleteFeedFetchCheckpoint,
  listFeedFetchCheckpoints,
  listFeedFetchErrors,
  listFeedFetchRuns,
  updateFeedFetchCheckpoint,
  type FeedFetchCheckpoint,
  type FeedFetchError,
  type FeedFetchRun,
} from "@/database";
import type {
  FeedCheckpointDto,
  FeedFetchErrorDto,
  FeedFetchRunDto,
} from "@/lib/feed/types";
import {
  FeedStateError,
  FeedValidationError,
  type FeedActor,
} from "./feedReviewService";

const ALLOWED_SITES = new Set(["fbb", "hcmus_main", "fetel", "mst", "math", "phys", "environment", "fis", "geology", "all"]);
const ALLOWED_MODES = new Set(["full", "retrieve", "extract"]);
const STALE_ORPHAN_RUN_MS = 90_000;
const activeRunProcesses = new Map<string, ChildProcess>();

function toRunDto(row: FeedFetchRun): FeedFetchRunDto {
  return {
    id: row.id,
    clubId: row.clubId,
    sourceSite: row.sourceSite,
    runType: row.runType,
    triggeredBy: row.triggeredBy,
    status: row.status,
    startedAt: row.startedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
    itemsFetched: row.itemsFetched,
    eventsExtracted: row.eventsExtracted,
    errorMessage: row.errorMessage,
    summary: row.summary ?? null,
  };
}

function toCheckpointDto(row: FeedFetchCheckpoint): FeedCheckpointDto {
  return {
    id: row.id,
    fetchTime: String(row.fetchTime).slice(0, 5),
    isActive: row.isActive,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function toErrorDto(row: FeedFetchError): FeedFetchErrorDto {
  return {
    id: row.id,
    runId: row.runId,
    url: row.url,
    sourceSite: row.sourceSite,
    error: row.error,
    attemptedAt: row.attemptedAt.toISOString(),
  };
}

function resolvePythonCommand(): { cmd: string; prefixArgs: string[] } {
  const candidates: Array<{ cmd: string; prefixArgs: string[] }> = [];
  const configured = process.env.PIPELINE_PYTHON?.trim();
  if (configured) {
    candidates.push({ cmd: configured, prefixArgs: [] });
  }

  const pipelineDir = path.join(process.cwd(), "pipeline");
  const venvCandidates = [
    path.join(pipelineDir, ".venv", "Scripts", "python.exe"),
    path.join(pipelineDir, ".venv", "bin", "python"),
    path.join(process.cwd(), ".venv", "Scripts", "python.exe"),
    path.join(process.cwd(), ".venv", "bin", "python"),
  ];
  for (const candidate of venvCandidates) {
    if (fs.existsSync(candidate)) {
      candidates.push({ cmd: candidate, prefixArgs: [] });
    }
  }

  candidates.push(
    { cmd: "py", prefixArgs: ["-3.12"] },
    { cmd: "py", prefixArgs: ["-3"] },
    { cmd: "python3", prefixArgs: [] },
    { cmd: "python", prefixArgs: [] },
  );

  let foundPythonMissingDeps: string | null = null;
  for (const probe of candidates) {
    const depCheck = spawnSync(
      probe.cmd,
      [...probe.prefixArgs, "-c", "import requests, bs4, dotenv, psycopg"],
      { encoding: "utf8", windowsHide: true },
    );
    if (depCheck.status === 0) {
      return probe;
    }

    const verCheck = spawnSync(probe.cmd, [...probe.prefixArgs, "--version"], {
      encoding: "utf8",
      windowsHide: true,
    });
    if (verCheck.status === 0 && !foundPythonMissingDeps) {
      const label = [probe.cmd, ...probe.prefixArgs].join(" ");
      const stderr = (depCheck.stderr || "").trim();
      const lastLine = stderr.split(/\r?\n/).pop()?.trim();
      foundPythonMissingDeps = lastLine ? `${label} (${lastLine})` : label;
    }
  }

  if (foundPythonMissingDeps) {
    throw new FeedStateError(
      "PYTHON_UNAVAILABLE",
      `Python interpreter ${foundPythonMissingDeps} is missing required pipeline packages. Run "pip install -r pipeline/requirements.txt" or set PIPELINE_PYTHON in .env.local.`,
    );
  }

  throw new FeedStateError(
    "PYTHON_UNAVAILABLE",
    "Python runtime not found. Set PIPELINE_PYTHON in .env.local or install Python 3.11+ with pipeline/requirements.txt.",
  );
}

function appendTail(current: string, chunk: Buffer | string, maxLen = 4000): string {
  const next = current + chunk.toString();
  return next.length > maxLen ? next.slice(next.length - maxLen) : next;
}

function spawnPipelineBackground(
  runId: string,
  scriptArgs: string[],
): void {
  const { cmd, prefixArgs } = resolvePythonCommand();
  const pipelineDir = path.join(process.cwd(), "pipeline");

  const child = spawn(cmd, [...prefixArgs, ...scriptArgs], {
    cwd: pipelineDir,
    env: { ...process.env, PYTHONUTF8: "1" },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });

  activeRunProcesses.set(runId, child);

  let stdoutTail = "";
  let stderrTail = "";
  child.stdout?.on("data", (chunk: Buffer) => {
    stdoutTail = appendTail(stdoutTail, chunk);
  });
  child.stderr?.on("data", (chunk: Buffer) => {
    stderrTail = appendTail(stderrTail, chunk);
  });

  child.on("error", (err) => {
    activeRunProcesses.delete(runId);
    void failFeedFetchRun(
      runId,
      `Failed to launch pipeline (${cmd}): ${err.message}`,
    ).catch(() => undefined);
  });

  child.on("close", (code, signal) => {
    activeRunProcesses.delete(runId);
    void (async () => {
      const latest = await findFeedFetchRunById(runId);
      if (!latest || (latest.status !== "queued" && latest.status !== "running")) {
        return;
      }
      const rawTail = (stderrTail.trim() || stdoutTail.trim())
        .split(/\r?\n/)
        .slice(-6)
        .join(" | ");
      const reason = rawTail
        ? `Pipeline exited (code=${code ?? "null"}, signal=${signal ?? "none"}): ${rawTail}`
        : `Pipeline exited unexpectedly with code ${code ?? "null"} (signal ${signal ?? "none"}).`;
      await failFeedFetchRun(runId, reason.slice(0, 1000));
    })().catch(() => undefined);
  });
}

async function guardActiveRunForSite(site: string, conflictMessage: string) {
  const active = await findActiveFeedFetchRunBySite(site);
  if (!active) return;

  const isTracked = activeRunProcesses.has(active.id);
  const ageMs = Date.now() - active.startedAt.getTime();
  if (!isTracked && ageMs > STALE_ORPHAN_RUN_MS) {
    await failFeedFetchRun(
      active.id,
      "Previous run exited unexpectedly or server restarted before completion.",
    );
    return;
  }

  throw new FeedStateError("RUN_IN_PROGRESS", conflictMessage);
}

export const FeedPipelineService = {
  async listRuns(params: {
    sourceSite?: string;
    page?: number;
    limit?: number;
  }) {
    const res = await listFeedFetchRuns({
      sourceSite:
        params.sourceSite && params.sourceSite !== "all"
          ? params.sourceSite
          : undefined,
      page: params.page ?? 1,
      limit: params.limit ?? 15,
    });
    return {
      data: res.items.map(toRunDto),
      meta: {
        total: res.total,
        page: res.page,
        limit: res.limit,
        totalPages: res.totalPages,
      },
    };
  },

  async triggerRun(
    actor: Pick<FeedActor, "id">,
    input: { site?: string; mode?: string; limit?: number; action?: string },
  ): Promise<FeedFetchRunDto> {
    if (input.action === "sqlite_import") {
      return this.triggerSqliteImport(actor);
    }

    const site = (input.site ?? "all").trim();
    if (!ALLOWED_SITES.has(site)) {
      throw new FeedValidationError("Unsupported feed source site.", {
        site: "Choose fbb, hcmus_main, fetel, mst, math, phys, environment, fis, geology, or all.",
      });
    }

    const mode = (input.mode ?? "full").trim() as "full" | "retrieve" | "extract";
    if (!ALLOWED_MODES.has(mode)) {
      throw new FeedValidationError("Unsupported pipeline mode.", {
        mode: "Choose full, retrieve, or extract.",
      });
    }

    const rawLimit = Number(input.limit ?? 20);
    const limit = Number.isFinite(rawLimit)
      ? Math.min(Math.max(Math.floor(rawLimit), 1), 100)
      : 20;

    await guardActiveRunForSite(
      site,
      `A feed run for "${site}" is already running. Wait for it to finish or cancel it.`,
    );

    // Verify Python and required pipeline packages exist before creating a queued run.
    resolvePythonCommand();

    const created = await createFeedFetchRun({
      sourceSite: site,
      runType: mode,
      triggeredBy: actor.id,
      status: "queued",
    });

    try {
      spawnPipelineBackground(created.id, [
        "-m",
        "run_feed",
        "--site",
        site,
        "--mode",
        mode,
        "--limit",
        String(limit),
        "--run-id",
        created.id,
      ]);
    } catch (error) {
      const msg =
        error instanceof Error ? error.message : "Failed to start pipeline.";
      await failFeedFetchRun(created.id, msg);
      throw error;
    }

    return toRunDto(created);
  },

  async triggerSqliteImport(actor: Pick<FeedActor, "id">): Promise<FeedFetchRunDto> {
    const sqlitePath = path.join(
      process.cwd(),
      "pipeline",
      "data",
      "retrieval.db",
    );
    if (!fs.existsSync(sqlitePath)) {
      throw new FeedValidationError(
        "No local SQLite file found at pipeline/data/retrieval.db.",
      );
    }

    await guardActiveRunForSite(
      "sqlite_import",
      "A SQLite import is already running.",
    );

    resolvePythonCommand();

    const created = await createFeedFetchRun({
      sourceSite: "sqlite_import",
      runType: "sqlite_import",
      triggeredBy: actor.id,
      status: "queued",
    });

    spawnPipelineBackground(created.id, [
      "-m",
      "sync_sqlite",
      "--sqlite",
      "data/retrieval.db",
      "--run-id",
      created.id,
    ]);

    return toRunDto(created);
  },

  async cancelRun(id: string): Promise<FeedFetchRunDto> {
    const existing = await findFeedFetchRunById(id);
    if (!existing) {
      throw new FeedStateError("RUN_NOT_FOUND", "Feed run was not found.");
    }

    const child = activeRunProcesses.get(id);
    if (child) {
      activeRunProcesses.delete(id);
      try {
        child.kill("SIGTERM");
      } catch {
        // Process may already have exited
      }
    }

    if (existing.status === "queued" || existing.status === "running") {
      const updated = await failFeedFetchRun(id, "Cancelled by administrator.");
      if (updated) {
        return toRunDto(updated);
      }
    }

    return toRunDto(existing);
  },

  async listErrors(params: {
    sourceSite?: string;
    page?: number;
    limit?: number;
  }) {
    const res = await listFeedFetchErrors({
      sourceSite: params.sourceSite,
      page: params.page ?? 1,
      limit: params.limit ?? 20,
    });
    return {
      data: res.items.map(toErrorDto),
      meta: {
        total: res.total,
        page: res.page,
        limit: res.limit,
        totalPages: res.totalPages,
      },
    };
  },

  async listCheckpoints(): Promise<FeedCheckpointDto[]> {
    const res = await listFeedFetchCheckpoints({
      page: 1,
      limit: 50,
      sortBy: "fetchTime",
      sortOrder: "asc",
    });
    return res.items.map(toCheckpointDto);
  },

  async createCheckpoint(
    actor: Pick<FeedActor, "id">,
    fetchTimeRaw: string,
  ): Promise<FeedCheckpointDto> {
    const normalized = fetchTimeRaw.trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(normalized)) {
      throw new FeedValidationError("Enter a valid 24-hour time (HH:MM).", {
        fetchTime: "Enter a valid 24-hour time (HH:MM).",
      });
    }
    const dbTime = `${normalized}:00`;
    const existing = await findFeedFetchCheckpointByTime(dbTime);
    if (existing) {
      throw new FeedStateError(
        "CHECKPOINT_EXISTS",
        `A checkpoint at ${normalized} already exists.`,
      );
    }

    const created = await createFeedFetchCheckpoint({
      fetchTime: dbTime,
      isActive: true,
      createdBy: actor.id,
    });
    return toCheckpointDto(created);
  },

  async updateCheckpoint(
    id: string,
    input: { isActive?: boolean; fetchTime?: string },
  ): Promise<FeedCheckpointDto> {
    const existing = await findFeedFetchCheckpointById(id);
    if (!existing) {
      throw new FeedStateError(
        "CHECKPOINT_NOT_FOUND",
        "Fetch checkpoint not found.",
      );
    }

    const patch: { isActive?: boolean; fetchTime?: string } = {};
    if (input.isActive !== undefined) {
      patch.isActive = Boolean(input.isActive);
    }
    if (input.fetchTime !== undefined) {
      const normalized = input.fetchTime.trim();
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(normalized)) {
        throw new FeedValidationError("Enter a valid 24-hour time (HH:MM).", {
          fetchTime: "Enter a valid 24-hour time (HH:MM).",
        });
      }
      patch.fetchTime = `${normalized}:00`;
    }

    const updated = await updateFeedFetchCheckpoint(id, patch);
    if (!updated) {
      throw new FeedStateError(
        "CHECKPOINT_NOT_FOUND",
        "Fetch checkpoint not found.",
      );
    }
    return toCheckpointDto(updated);
  },

  async deleteCheckpoint(id: string): Promise<void> {
    const deleted = await hardDeleteFeedFetchCheckpoint(id);
    if (!deleted) {
      throw new FeedStateError(
        "CHECKPOINT_NOT_FOUND",
        "Fetch checkpoint not found.",
      );
    }
  },
};

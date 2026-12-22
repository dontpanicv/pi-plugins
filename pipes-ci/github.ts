// The repository's workflow runs as the GitHub CLI reads them (`gh api`, with the login `gh` has on this machine): one
// call for the runs, one more for the jobs of each active run, and one for each failed run, kept since it won't change.

import { homedir } from "node:os";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { runProgram } from "@earendil-works/pi-roam/v1/server/shell-env";
import { isActive, type Job, type Outcome, REPOSITORY, type Run } from "./own.ts";

/** Runs `gh` with `args` and answers what it printed. */
export type Gh = (args: readonly string[], signal: AbortSignal) => Promise<string>;

/** Reads the newest runs, newest first. */
export type ReadRuns = (signal: AbortSignal) => Promise<Run[]>;

/** How many runs show. */
const RUNS = 20;

/** The fields of a run and of a job that are read, so `gh` prints no more. */
const RUN_FIELDS =
	"[.workflow_runs[] | {id, run_attempt, name, display_title, head_branch, status, conclusion, run_started_at, updated_at, html_url}]";
const JOB_FIELDS = "[.jobs[] | {id, name, status, conclusion, html_url}]";

type GitHubRun = {
	readonly id: number;
	readonly run_attempt: number;
	readonly name: string | null;
	readonly display_title: string;
	readonly head_branch: string | null;
	readonly status: string;
	readonly conclusion: string | null;
	readonly run_started_at: string;
	readonly updated_at: string;
	readonly html_url: string;
};

type GitHubJob = {
	readonly id: number;
	readonly name: string;
	readonly status: string;
	readonly conclusion: string | null;
	readonly html_url: string;
};

/** Reads runs through `gh`, keeping the jobs of failed runs between reads. */
export function runsReader(gh: Gh = runGh): ReadRuns {
	let failedJobs = new Map<string, Job[]>();
	const jobsOf = async (run: number, signal: AbortSignal): Promise<Job[]> => {
		const path = `repos/${REPOSITORY}/actions/runs/${run}/jobs?per_page=100`;
		const jobs = JSON.parse(await gh(["api", path, "--jq", JOB_FIELDS], signal)) as GitHubJob[];
		return jobs.map((job) => ({
			id: String(job.id),
			name: job.name,
			outcome: outcomeOf(job.status, job.conclusion),
			url: job.html_url,
		}));
	};
	return async (signal) => {
		const path = `repos/${REPOSITORY}/actions/runs?per_page=${RUNS}`;
		const found = JSON.parse(await gh(["api", path, "--jq", RUN_FIELDS], signal)) as GitHubRun[];
		const kept = new Map<string, Job[]>();
		const runs = await Promise.all(
			found.map(async (run): Promise<Run> => {
				const outcome = outcomeOf(run.status, run.conclusion);
				let jobs: Job[] = [];
				if (isActive({ outcome })) jobs = await jobsOf(run.id, signal);
				else if (outcome === "failed") {
					const attempt = `${run.id}:${run.run_attempt}`;
					jobs = failedJobs.get(attempt) ?? (await jobsOf(run.id, signal));
					kept.set(attempt, jobs);
				}
				return {
					id: String(run.id),
					title: run.display_title,
					workflow: run.name ?? "",
					branch: run.head_branch ?? "",
					outcome,
					startedAt: timeOf(run.run_started_at),
					endedAt: timeOf(run.updated_at),
					url: run.html_url,
					jobs,
				};
			}),
		);
		failedJobs = kept;
		return runs;
	};
}

/** GitHub's status and conclusion as one outcome. */
export function outcomeOf(status: string, conclusion: string | null): Outcome {
	if (status === "in_progress") return "running";
	if (status === "waiting") return "waiting";
	if (status !== "completed") return "queued";
	switch (conclusion) {
		case "success":
			return "passed";
		case "cancelled":
			return "cancelled";
		case "skipped":
		case "neutral":
		case "stale":
			return "skipped";
		default:
			return "failed";
	}
}

/** GitHub's time in milliseconds. */
function timeOf(text: string): EpochMs {
	// The brand is made here, from GitHub's own time.
	return Date.parse(text) as EpochMs;
}

/** Runs the machine's `gh`; a failure throws the first line it printed. */
async function runGh(args: readonly string[], signal: AbortSignal): Promise<string> {
	const { code, stdout, stderr } = await runProgram("gh", args, {
		// An app started from the Dock has no Homebrew folder in its PATH.
		env: {
			...process.env,
			PATH: `${process.env.PATH ?? ""}:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin`,
			GH_PROMPT_DISABLED: "1",
			NO_COLOR: "1",
		},
		cwd: homedir(),
		timeoutMs: 20_000,
		maxBytes: 4 * 1024 * 1024,
		signal,
		texts: {
			start: "The GitHub CLI (gh) did not start.",
			long: "GitHub did not answer in time.",
			much: "GitHub sent too much data.",
			stopped: "Stopped.",
		},
	});
	if (code !== 0) throw new Error(stderr.toString("utf8").trim().split("\n")[0] || `gh ended with code ${code}.`);
	return stdout.toString("utf8");
}

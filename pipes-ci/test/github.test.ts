// The runs read through a stand-in `gh`: GitHub's states as outcomes, jobs of active and failed runs only, a failed
// run's jobs read once; and the poll keeping its runs through a failed read.

import assert from "node:assert/strict";
import { it } from "node:test";
import { outcomeOf, runsReader } from "../github.ts";
import type { CiState } from "../own.ts";
import { pollRuns } from "../poll.ts";

const run = (id: number, status: string, conclusion: string | null) => ({
	id,
	run_attempt: 1,
	name: "PR checks",
	display_title: `Run ${id}`,
	head_branch: "main",
	status,
	conclusion,
	run_started_at: "2026-12-22T11:00:00Z",
	updated_at: "2026-12-22T11:05:00Z",
	html_url: `https://github.com/runs/${id}`,
});

it("reads the jobs of active runs each time, of failed runs once, of passed runs never", async () => {
	const asked: string[] = [];
	const read = runsReader(async ([, path = ""]) => {
		asked.push(path.replace(/^.*\/runs/, "").replace(/\?.*$/, ""));
		if (!path.includes("/jobs"))
			return JSON.stringify([
				run(1, "in_progress", null),
				run(2, "completed", "failure"),
				run(3, "completed", "success"),
			]);
		return JSON.stringify([
			{
				id: 9,
				name: "Unit tests",
				status: "completed",
				conclusion: "failure",
				html_url: "https://github.com/jobs/9",
			},
		]);
	});
	const { signal } = new AbortController();
	const runs = await read(signal);
	await read(signal);
	assert.deepEqual(
		runs.map(({ id, outcome, jobs }) => [id, outcome, jobs.length]),
		[
			["1", "running", 1],
			["2", "failed", 1],
			["3", "passed", 0],
		],
	);
	assert.deepEqual(asked, ["", "/1/jobs", "/2/jobs", "", "/1/jobs"]);
});

it("names every GitHub state", () => {
	assert.equal(outcomeOf("queued", null), "queued");
	assert.equal(outcomeOf("waiting", null), "waiting");
	assert.equal(outcomeOf("completed", "timed_out"), "failed");
	assert.equal(outcomeOf("completed", "cancelled"), "cancelled");
	assert.equal(outcomeOf("completed", "neutral"), "skipped");
});

it("shows why a read failed", async () => {
	const shown = await new Promise<CiState>((resolve) => {
		const stop = pollRuns(
			async () => {
				throw new Error("gh: Not Found (HTTP 404)");
			},
			(state) => {
				stop();
				resolve(state);
			},
		);
	});
	assert.deepEqual(shown, { loaded: true, runs: [], error: "gh: Not Found (HTTP 404)" });
});

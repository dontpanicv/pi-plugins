// The pure parts: a thread's group, when a schedule runs next, a pull request as the project keeps it, names and
// prompts.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PullRequest } from "../contract.ts";
import { type GitHubPr, prAddressIn, pullRequest, slugOf } from "../git.ts";
import { groupOf, IDLE_RESOLVES_MS, resolvesItself, stateOf } from "../groups.ts";
import { coordinatorSection, threadSection } from "../prompt.ts";
import { nextRun } from "../times.ts";

const PR: PullRequest = {
	url: "https://github.com/a/b/pull/1",
	number: 1,
	title: "Fix",
	state: "open",
	draft: false,
	approved: false,
	autoMerge: false,
	checks: "passing",
	head: "abc",
	commentedAt: 0,
};
const idle = { attention: "none", run: "idle" } as const;

describe("a thread's group", () => {
	const info = (pr: PullRequest | null = null, resolvedAt = 0) => ({ pr, resolvedAt });
	it("follows its session, then its pull request", () => {
		assert.equal(groupOf(idle, undefined), "idle");
		assert.equal(groupOf({ attention: "working", run: "busy" }, info(PR)), "working");
		assert.equal(groupOf({ attention: "needs-you", run: "busy" }, info(PR)), "waiting");
		assert.equal(groupOf({ attention: "failed", run: "failed" }, info()), "waiting");
		assert.equal(groupOf(idle, info(PR)), "review");
		assert.equal(groupOf(idle, info({ ...PR, approved: true, autoMerge: true })), "landing");
		assert.equal(groupOf(idle, info({ ...PR, state: "merged" })), "idle");
		assert.equal(groupOf({ attention: "needs-you", run: "busy" }, info(PR, 5)), "resolved");
	});
	it("tells the coordinator a failure from a question", () => {
		assert.equal(stateOf({ attention: "failed", run: "failed" }, info()), "failed");
		assert.equal(stateOf({ attention: "needs-you", run: "busy" }, info()), "waiting-for-person");
	});
	it("resolves by itself once merged or a week idle, never with a pull request open or a question", () => {
		const now = 10 * IDLE_RESOLVES_MS;
		const old = { ...idle, touchedAt: 1 };
		assert.equal(resolvesItself({ ...idle, touchedAt: now }, info({ ...PR, state: "merged" }), now), true);
		assert.equal(resolvesItself(old, info(), now), true);
		assert.equal(resolvesItself({ ...idle, touchedAt: now - 1000 }, info(), now), false);
		assert.equal(resolvesItself(old, info(PR), now), false);
		assert.equal(resolvesItself({ ...old, attention: "needs-you" }, info(), now), false);
	});
});

describe("a schedule's next run", () => {
	const at = (text: string) => Temporal.ZonedDateTime.from(text).epochMilliseconds;
	const weekdays = [1, 2, 3, 4, 5];
	it("is today if still ahead, else the next day it runs on", () => {
		const nine = { time: "09:00", days: weekdays, timezone: "Europe/Prague" };
		// 2026-01-02 is a Friday.
		assert.equal(nextRun(nine, at("2026-01-02T08:00[Europe/Prague]")), at("2026-01-02T09:00[Europe/Prague]"));
		assert.equal(nextRun(nine, at("2026-01-02T09:00[Europe/Prague]")), at("2026-01-05T09:00[Europe/Prague]"));
	});
	it("comes a week later for its one day, and keeps the local time over a clock change", () => {
		const sunday = { time: "09:00", days: [7], timezone: "Europe/Prague" };
		assert.equal(nextRun(sunday, at("2026-03-22T09:00[Europe/Prague]")), at("2026-03-29T09:00[Europe/Prague]"));
	});
	it("refuses a zone nobody knows", () => {
		assert.throws(() => nextRun({ time: "09:00", days: [], timezone: "Nowhere/Land" }, 0), RangeError);
	});
});

describe("GitHub", () => {
	const raw: GitHubPr = {
		url: PR.url,
		number: 1,
		title: "Fix",
		state: "OPEN",
		isDraft: false,
		reviewDecision: "APPROVED",
		autoMergeRequest: {},
		statusCheckRollup: [{ status: "COMPLETED", conclusion: "SUCCESS" }],
		headRefOid: "abc",
		comments: [{ createdAt: "2026-01-01T00:00:00Z" }],
		reviews: [{ submittedAt: "2026-01-02T00:00:00Z" }, { submittedAt: null }],
	};
	it("reads a pull request", () => {
		const read = pullRequest(raw);
		assert.deepEqual([read.state, read.approved, read.autoMerge, read.checks], ["open", true, true, "passing"]);
		assert.equal(read.commentedAt, Date.parse("2026-01-02T00:00:00Z"));
	});
	it("sums up checks: failing first, then pending", () => {
		const checks = (...statusCheckRollup: GitHubPr["statusCheckRollup"]) =>
			pullRequest({ ...raw, statusCheckRollup }).checks;
		const running = { status: "IN_PROGRESS", conclusion: null };
		assert.equal(checks(), "none");
		assert.equal(checks(running, { status: "COMPLETED", conclusion: "FAILURE" }), "failing");
		assert.equal(checks(running), "pending");
		assert.equal(checks({ state: "PENDING" }), "pending");
		assert.equal(checks({ state: "SUCCESS" }), "passing");
	});
	it("finds the pull request a message names, and names branches safely", () => {
		assert.equal(
			prAddressIn("See https://github.com/a/b/pull/1, then https://github.com/a/b/pull/22."),
			"https://github.com/a/b/pull/22",
		);
		assert.equal(prAddressIn("nothing"), undefined);
		assert.equal(
			slugOf("Příliš žluťoučký: fix --login & /auth"),
			"pr-i-lis-z-lut-ouc-ky-fix-login-auth".slice(0, 40),
		);
		assert.equal(slugOf("…"), "thread");
	});
});

describe("the prompts", () => {
	const project = { goal: "Fast", instructions: "Branch from main.", paused: false, filesFolder: "/f" };
	it("give both the goal and the instructions, and each its role", () => {
		const coordinator = coordinatorSection({ ...project, schedules: [] });
		const thread = threadSection(project, { branch: "thread/x" });
		for (const text of [coordinator, thread]) assert.match(text, /goal: Fast[\s\S]*Branch from main\./);
		assert.match(coordinator, /You are the coordinator/);
		assert.match(thread, /on branch thread\/x/);
		assert.match(threadSection(project, undefined), /share your working folder/);
	});
});

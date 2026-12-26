// The pure parts: a thread's group, when a schedule runs next, a pull request as the project keeps it, names and
// prompts.
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { PullRequest } from "../contract.ts";
import { type GitHubPr, prAddressIn, pullRequest, slugOf } from "../git.ts";
import { groupOf, IDLE_RESOLVES_MS, resolvesItself, stateOf } from "../groups.ts";
import { refusedInSpace, refusedReadOnly } from "../guard.ts";
import { readArgs } from "../look-tools.ts";
import { spaceSection, threadSection } from "../prompt.ts";
import { answerText } from "../questions.ts";
import { arranged } from "../rail-order.ts";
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
const idle = { asking: false, run: "idle" } as const;

describe("a thread's group", () => {
	const info = (pr: PullRequest | null = null, resolvedAt = 0) => ({ pr, resolvedAt });
	it("follows its session, then its pull request", () => {
		assert.equal(groupOf(idle, undefined), "idle");
		assert.equal(groupOf({ asking: false, run: "busy" }, info(PR)), "working");
		assert.equal(groupOf({ asking: true, run: "busy" }, info(PR)), "waiting");
		assert.equal(groupOf({ asking: false, run: "failed" }, info()), "waiting");
		assert.equal(groupOf(idle, info(PR)), "review");
		assert.equal(groupOf(idle, info({ ...PR, approved: true, autoMerge: true })), "landing");
		assert.equal(groupOf(idle, info({ ...PR, state: "merged" })), "idle");
		assert.equal(groupOf({ asking: true, run: "busy" }, info(PR, 5)), "resolved");
	});
	it("tells a failure from a question", () => {
		assert.equal(stateOf({ asking: false, run: "failed" }, info()), "failed");
		assert.equal(stateOf({ asking: true, run: "busy" }, info()), "waiting-for-person");
	});
	it("resolves by itself once merged or a week idle, never with a pull request open or a question", () => {
		const now = 10 * IDLE_RESOLVES_MS;
		const old = { ...idle, touchedAt: 1 };
		assert.equal(resolvesItself({ ...idle, touchedAt: now }, info({ ...PR, state: "merged" }), now), true);
		assert.equal(resolvesItself(old, info(), now), true);
		assert.equal(resolvesItself({ ...idle, touchedAt: now - 1000 }, info(), now), false);
		assert.equal(resolvesItself(old, info(PR), now), false);
		assert.equal(resolvesItself({ ...old, asking: true }, info(), now), false);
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
	const space = { goal: "Fast", instructions: "Branch from main.", filesFolder: "/f" };
	it("give both the goal and the instructions, and each its role", () => {
		const own = spaceSection({ ...space, paused: false, schedules: [] });
		const thread = threadSection({ ...space, branch: "thread/x", readOnly: false });
		for (const text of [own, thread]) assert.match(text, /goal: Fast[\s\S]*Branch from main\./);
		assert.match(own, /This session is a Space/);
		assert.match(thread, /on branch thread\/x/);
		assert.match(threadSection({ ...space, branch: "", readOnly: false }), /share your working folder/);
		assert.match(threadSection({ ...space, branch: "", readOnly: true }), /You are read-only/);
	});
});

describe("what an agent may not call", () => {
	it("keeps a Space from files and commands, and lets it do the rest", () => {
		for (const name of ["edit", "write", "bash", "pi__terminals__tools__send", "vojtech__credentials__tools__run"])
			assert.match(refusedInSpace(name) ?? "", /changes no files/);
		for (const name of ["read", "start_thread", "memory", "pi__markdown_documents__document__make"])
			assert.equal(refusedInSpace(name), undefined);
	});
	it("lets a read-only thread only look: what isn't known to read is refused", () => {
		for (const name of ["read", "search_files", "git_read", "codemode", "ask_person"])
			assert.equal(refusedReadOnly(name, {}), undefined);
		for (const name of ["bash", "edit", "pi__subagents__tools__spawn", "mcp__anything__delete", "a_new_tool"])
			assert.match(refusedReadOnly(name, {}) ?? "", /read-only/);
		assert.equal(refusedReadOnly("memory", { command: "view" }), undefined);
		assert.match(refusedReadOnly("memory", { command: "create" }) ?? "", /read-only/);
	});
	it("takes no option where git and gh take a revision or a path", () => {
		assert.throws(() => readArgs("log", "--output=/tmp/x", undefined), /no revision/);
		assert.throws(() => readArgs("pr", "1; rm -rf /", undefined), /number or its address/);
		assert.deepEqual(readArgs("pr-diff", "12", undefined), ["gh", "pr", "diff", "12"]);
		assert.deepEqual(readArgs("diff", "main...x", "-p").slice(-3), ["main...x", "--", "./-p"]);
	});
});

describe("an answer to questions", () => {
	const questions = [
		{ question: "Which port?", options: [{ label: "80" }, { label: "81" }] },
		{ question: "Which checks?", options: [{ label: "tests" }, { label: "lint" }], several: true },
		{ question: "Ship today?", options: [{ label: "Yes", recommended: true }, { label: "No" }] },
	];
	it("says what was picked and written, and what was left open: never a recommendation as a yes", () => {
		const picks = [
			{ picked: [1], own: "" },
			{ picked: [0, 1], own: " and types " },
		];
		assert.equal(
			answerText(questions, picks),
			"Which port?\n- 81\n\nWhich checks?\n- tests\n- lint\n- and types\n\nShip today?\n- (not answered)",
		);
	});
});

describe("the sidebar's graph", () => {
	const graph = [
		{
			session: "S",
			threads: [
				{ thread: "t1", group: "working" },
				{ thread: "t2", group: "idle" },
				{ thread: "gone", group: "idle" },
			],
		},
		{ session: "E", threads: [] },
	] as const;
	it("puts a Space's threads under it where the first of them stood, and leaves the rest in place", () => {
		const rows = arranged(["note", "a", "t2", "b", "S", "t1", "E", "place"], graph);
		assert.deepEqual(
			rows.map(({ id }) => id),
			["note", "a", "S", "t2", "t1", "b", "E", "place"],
		);
		assert.deepEqual(rows[2]!.mark, { kind: "space", branches: true });
		assert.deepEqual(rows[3]!.mark, { kind: "thread", group: "idle", last: false });
		assert.deepEqual(rows[4]!.mark, { kind: "thread", group: "working", last: true });
		assert.deepEqual(rows[6]!.mark, { kind: "space", branches: false });
		assert.equal(rows[1]!.mark, undefined);
	});
	it("marks a thread whose Space is elsewhere, and changes nothing without Spaces", () => {
		assert.deepEqual(arranged(["t1", "a"], graph), [
			{ id: "t1", mark: { kind: "apart", group: "working" } },
			{ id: "a" },
		]);
		assert.deepEqual(arranged(["a", "b"], []), [{ id: "a" }, { id: "b" }]);
	});
});

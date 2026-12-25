// Anthropic's answer as limits, and the reading: a failed read keeps what was known, a new holder asks nothing again.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { claudeLimits } from "../claude.ts";
import type { Subscription } from "../own.ts";
import { type Memory, nextAsk, pollLimits, type ReadSubscriptions } from "../poll.ts";

const RESET = "2026-12-25T15:00:00Z";
const AT = Date.parse(RESET);
const HOUR = 3_600_000;

it("reads Claude's session, week and single models' weeks, the tightest first", () => {
	const limits = claudeLimits({
		five_hour: { utilization: 38, resets_at: RESET },
		seven_day: { utilization: 0, resets_at: null },
		seven_day_opus: { utilization: 10, resets_at: RESET },
		seven_day_sonnet: { utilization: 60, resets_at: RESET },
		extra_usage: null,
	});
	assert.deepEqual(
		limits.map(({ id, left, resetsAt, lengthMs, model }) => [id, left, resetsAt, lengthMs / HOUR, model]),
		[
			["session", 62, AT, 5, ""],
			["week", 100, 0, 168, ""],
			["week:Sonnet", 40, AT, 168, "Sonnet"],
			["week:Opus", 90, AT, 168, "Opus"],
		],
	);
	assert.deepEqual(claudeLimits({ five_hour: null }), []);
	assert.deepEqual(claudeLimits("no"), []);
});

it("reads the weeks of single models from the newer list of limits", () => {
	const limits = claudeLimits({
		five_hour: null,
		seven_day: { utilization: 25, resets_at: RESET },
		seven_day_opus: null,
		limits: [
			{ kind: "weekly_all", percent: 25, resets_at: RESET, scope: null },
			{
				kind: "weekly_scoped",
				percent: 27,
				resets_at: RESET,
				scope: { model: { id: null, display_name: "Fable" } },
			},
		],
	});
	assert.deepEqual(
		limits.map(({ left, model }) => [left, model]),
		[
			[75, ""],
			[73, "Fable"],
		],
	);
});

const subscription: Subscription = {
	id: "a",
	name: "Anthropic",
	limits: [{ id: "week", left: 93, resetsAt: AT as EpochMs, lengthMs: 168 * HOUR, model: "" }],
	readAt: 1 as EpochMs,
	error: "",
};

/** What a poll tells first. */
async function told(read: ReadSubscriptions, memory: Memory): Promise<Subscription[]> {
	return new Promise((resolve) => {
		const stop = pollLimits(read, memory, (next) => {
			queueMicrotask(() => stop());
			resolve(next);
		});
	});
}

it("asks nothing again for a new holder, and keeps what was known when a read fails", async () => {
	const memory: Memory = { askAt: 0 };
	let asked = 0;
	const read = async () => {
		asked += 1;
		return [subscription];
	};
	assert.deepEqual(await told(read, memory), [subscription]);
	assert.deepEqual(await told(read, memory), [subscription]);
	assert.equal(asked, 1);
	memory.askAt = 0;
	const answers: Subscription[][] = [];
	await new Promise<void>((resolve) => {
		const failing = async () => {
			throw new Error("no network");
		};
		const stop = pollLimits(failing, memory, (next) => {
			answers.push(next);
			if (answers.length < 2) return;
			queueMicrotask(() => stop());
			resolve();
		});
	});
	assert.deepEqual(answers, [[subscription], [{ ...subscription, error: "no network" }]]);
});

it("says why nothing was ever read", async () => {
	const [first] = await told(
		async () => {
			throw new Error("Anthropic answered 500.");
		},
		{ askAt: 0 },
	);
	assert.deepEqual([first?.limits, first?.error], [[], "Anthropic answered 500."]);
});

it("asks again after five minutes, or just after a reset before that", () => {
	const resets = (at: number) => [
		{ ...subscription, limits: [{ ...subscription.limits[0]!, resetsAt: at as EpochMs }] },
	];
	assert.equal(nextAsk(resets(10 * HOUR), 0), 300_000);
	assert.equal(nextAsk(resets(120_000), 0), 125_000);
	assert.equal(nextAsk([], 0), 300_000);
});

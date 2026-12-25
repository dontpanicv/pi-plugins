// How a limit stands against its time, and when one used too fast runs out.

import assert from "node:assert/strict";
import { it } from "node:test";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import { duration, paceOf } from "../pace.ts";

const HOUR = 3_600_000;
const NOW = 1_800_000_000_000;
const limit = (left: number, hoursLeft: number) => ({
	id: "x",
	left,
	resetsAt: (NOW + hoursLeft * HOUR) as EpochMs,
	lengthMs: 10 * HOUR,
	model: "",
});

it("compares what is left with the time left", () => {
	assert.equal(paceOf(limit(80, 5), NOW).standing, "spare");
	assert.equal(paceOf(limit(52, 5), NOW).standing, "on");
	assert.equal(paceOf(limit(30, 5), NOW).standing, "over");
	assert.equal(paceOf(limit(30, 5), NOW).time, 50);
});

it("says when a limit used too fast runs out", () => {
	// 75% went in 5 hours: the last 25% go in 5/3 hours.
	assert.equal(Math.round((paceOf(limit(25, 5), NOW).outAt! - NOW) / 60_000), 100);
	assert.equal(paceOf(limit(0, 5), NOW).outAt, NOW);
	assert.equal(paceOf(limit(80, 5), NOW).outAt, undefined);
});

it("has no pace for a limit that isn't running, and takes one past its reset as whole", () => {
	assert.deepEqual(paceOf({ ...limit(100, 0), resetsAt: 0 as EpochMs }, NOW), {
		left: 100,
		time: undefined,
		standing: "none",
		outAt: undefined,
	});
	assert.equal(paceOf(limit(3, -1), NOW).left, 100);
});

it("writes a time in its two largest units", () => {
	assert.equal(duration(10_000), "1m");
	assert.equal(duration(2 * HOUR + 10 * 60_000), "2h 10m");
	assert.equal(duration(76 * HOUR), "3d 4h");
	assert.equal(duration(48 * HOUR), "2d");
});

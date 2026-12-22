// When a reminder is due, from what an agent says.
import assert from "node:assert/strict";
import { it } from "node:test";
import { dueAt, shown } from "../times.ts";

const PRAGUE = "Europe/Prague";
/** 2026-01-10 21:30 in Prague. */
const NOW = Date.parse("2026-01-10T21:30:00+01:00");
const due = (when: Parameters<typeof dueAt>[0]) => shown(dueAt(when, NOW, PRAGUE), PRAGUE);

it("counts minutes from now", () => {
	assert.equal(due({ minutes: 10 }), "2026-01-10T21:40:00+01:00");
	assert.equal(due({ minutes: 0.5 }), "2026-01-10T21:30:30+01:00");
});

it("takes a time of day's next occurrence", () => {
	assert.equal(due({ at: "22:00" }), "2026-01-10T22:00:00+01:00");
	assert.equal(due({ at: "7:15" }), "2026-01-11T07:15:00+01:00");
	assert.equal(due({ at: "16:00", timezone: "America/New_York" }), "2026-01-10T22:00:00+01:00");
});

it("takes a local date and time, and an exact one", () => {
	assert.equal(due({ at: "2026-07-01T09:00" }), "2026-07-01T09:00:00+02:00");
	assert.equal(due({ at: "2026-01-10T21:00:00Z" }), "2026-01-10T22:00:00+01:00");
});

it("refuses what it can't use", () => {
	assert.throws(() => due({}), /either `minutes` or `at`/);
	assert.throws(() => due({ minutes: 1, at: "22:00" }), /either `minutes` or `at`/);
	assert.throws(() => due({ minutes: 0 }), /more than 0/);
	assert.throws(() => due({ at: "tonight" }), /can't read `at`/);
	assert.throws(() => due({ at: "25:00" }), /can't read `at`/);
	assert.throws(() => due({ at: "2025-01-01T00:00" }), /in the past/);
	assert.throws(() => due({ minutes: 60 * 24 * 400 }), /at most a year/);
});

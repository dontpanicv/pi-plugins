// When a reminder is due, from what an agent says: minutes from now, or a time of day or date in a time zone.

import { invalid } from "@earendil-works/pi-roam/v1";

/** The furthest ahead a reminder may be. */
const FURTHEST_MS = 366 * 24 * 60 * 60_000;

/** What an agent says about when: exactly one of `minutes` and `at`. */
export type When = {
	readonly minutes?: number;
	readonly at?: string;
	readonly timezone?: string;
};

/** A time of day alone: `22:00`, `7:30`, `22:00:15`. */
const TIME_OF_DAY = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

/** An exact time: it names its offset (`Z`, `+01:00`). */
const WITH_OFFSET = /T.*(?:Z|[+-]\d{2}(?::?\d{2})?)$/i;

/**
 * When `when` is, in epoch milliseconds, counted from `now`: `minutes` from now; `at` a time of day (its next
 * occurrence), a local date and time, or an exact one with an offset. Local is `timezone`, else `home`. Refused when it
 * is unreadable, past, or more than a year ahead.
 */
export function dueAt(when: When, now: number, home: string): number {
	const due = timeOf(when, now, home);
	if (due <= now) throw invalid("args", `reminders: ${when.at} is in the past (now: ${shown(now, home)})`);
	if (due - now > FURTHEST_MS) throw invalid("args", "reminders: at most a year ahead");
	return due;
}

function timeOf({ minutes, at, timezone }: When, now: number, home: string): number {
	if ((minutes === undefined) === (at === undefined))
		throw invalid("args", "reminders: give either `minutes` or `at`, not both");
	if (minutes !== undefined) {
		if (!(minutes > 0)) throw invalid("args", "reminders: `minutes` must be more than 0");
		return Math.round(now + minutes * 60_000);
	}
	const text = at!.trim();
	const zone = timezone ?? home;
	try {
		if (WITH_OFFSET.test(text)) return Temporal.Instant.from(text).epochMilliseconds;
		const time = TIME_OF_DAY.exec(text);
		if (time === null) return Temporal.PlainDateTime.from(text).toZonedDateTime(zone).epochMilliseconds;
		const here = Temporal.Instant.fromEpochMilliseconds(now).toZonedDateTimeISO(zone);
		const [, hour, minute, second = "0"] = time;
		const plainTime = Temporal.PlainTime.from(
			{ hour: Number(hour), minute: Number(minute), second: Number(second) },
			{ overflow: "reject" },
		);
		const day = here.toPlainDate();
		const today = day.toZonedDateTime({ timeZone: zone, plainTime }).epochMilliseconds;
		return today > now
			? today
			: day.add({ days: 1 }).toZonedDateTime({ timeZone: zone, plainTime }).epochMilliseconds;
	} catch (error) {
		throw invalid(
			"args",
			`reminders: can't read \`at\` ${JSON.stringify(text)} in ${zone} (use 22:00, 2026-01-31T09:00 or an ISO time ` +
				`with an offset): ${error instanceof Error ? error.message : String(error)}`,
		);
	}
}

/** `at` as an agent reads it: the local time in `zone` with its offset, to the second. */
export function shown(at: number, zone: string): string {
	return Temporal.Instant.fromEpochMilliseconds(at)
		.toZonedDateTimeISO(zone)
		.toString({ smallestUnit: "second", timeZoneName: "never" });
}

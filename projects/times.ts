// When a schedule runs next. Pure.

/** The next time after `after` that is `time` ("09:00") in `timezone` on one of `days` (Monday 1; none: any day). */
export function nextRun(
	{ time, days, timezone }: { readonly time: string; readonly days: readonly number[]; readonly timezone: string },
	after: number,
): number {
	const now = Temporal.Instant.fromEpochMilliseconds(after).toZonedDateTimeISO(timezone);
	const at = Temporal.PlainTime.from(time);
	for (let ahead = 0; ahead <= 8; ahead++) {
		const day = now.toPlainDate().add({ days: ahead });
		if (days.length > 0 && !days.includes(day.dayOfWeek)) continue;
		const run = day.toZonedDateTime({ timeZone: timezone, plainTime: at }).epochMilliseconds;
		if (run > after) return run;
	}
	throw new RangeError(`projects: no next run for ${time} on ${days.join(",")}`);
}

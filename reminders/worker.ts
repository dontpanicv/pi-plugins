// The agents' reminder tools (`vojtech__reminders__tools__set`, `__list`, `__cancel`), the main conversation's only: a
// reminder is delivered there.

import { arr, bool, defineFacet, described, type EpochMs, num, obj, opt, str } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import { answered, defineTool, switchedTools, switchesTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { CANCEL_TOOL, LIST_TOOL, REMINDER_SWITCHES, ReminderToolsKind, SET_TOOL } from "./contract.ts";
import { NOTE_MAX, type Reminder, ReminderId, SessionReminders } from "./own.ts";
import { dueAt, shown } from "./times.ts";

/** A waiting reminder as the agents read it: its time in the zone it was asked in. */
const Waiting = obj({
	reminder: described(ReminderId, "The reminder's id: what `cancel` takes."),
	at: described(str(), "When it is due: local time with its offset."),
	note: str(),
});

export default defineFacet((_host, self) => {
	switchedTools(self, ReminderToolsKind, [setTool(), listTool(), cancelTool()]);
	switchesTools(self, ReminderToolsKind, {
		description:
			"Reminders: wake yourself up later with a note to yourself, in some minutes or at a time of day (a person says " +
			'"wake up in 10 minutes", "check again at 22:00", or you wait for something slow).',
		names: REMINDER_SWITCHES,
		seed: "Reminders",
		scope: "main",
	});
});

function setTool() {
	return defineTool({
		name: SET_TOOL,
		description:
			"Sets a reminder for yourself: at that time your note comes back to you as a new input in this conversation and " +
			"starts a turn. Then end your turn, never sleep or poll until then. Give `minutes` or `at`. It outlives " +
			"restarts; one due while Pi was off comes when it starts. Answers when it is due: tell the person.",
		parameters: obj({
			note: described(
				str({ min: 1, max: NOTE_MAX }),
				"What to do when it comes, for yourself: enough to act on without remembering more.",
			),
			minutes: opt(described(num(), "Minutes from now, more than 0 (0.5 is 30 seconds).")),
			at: opt(
				described(
					str({ min: 1, max: 100 }),
					"A time of day (22:00: its next occurrence), a local date and time (2026-01-31T09:00), or an ISO time " +
						"with an offset.",
				),
			),
			timezone: opt(
				described(
					str({ min: 1, max: 100 }),
					"The IANA zone `at` is local to (Europe/Prague); left out: the zone of the machine Pi runs on.",
				),
			),
		}),
		structuredOutputSchema: Waiting,
		scope: "main",
		execute: async ({ note, ...when }, _api, context) => {
			const due = dueAt(when, Date.now(), HOME) as EpochMs;
			const kept = await chord(
				async (ctx) => (await ctx.get(SessionReminders, {})).set({ dueAt: due, note }, ctx),
				context,
			);
			return answered(waiting(kept, when.timezone ?? HOME));
		},
	});
}

function listTool() {
	return defineTool({
		name: LIST_TOOL,
		description: "Lists this session's waiting reminders, the next first.",
		parameters: obj({}),
		structuredOutputSchema: arr(Waiting),
		replay: "safe",
		scope: "main",
		execute: async (_args, _api, context) => {
			const kept = await chord(async (ctx) => (await ctx.get(SessionReminders, {})).list({}, ctx), context);
			return answered(kept.map((reminder) => waiting(reminder, HOME)));
		},
	});
}

function cancelTool() {
	return defineTool({
		name: CANCEL_TOOL,
		description:
			`Cancels a waiting reminder (\`reminder\` from ${LIST_TOOL} or a set's answer). ` +
			"Answers `{ cancelled }`: false when it already came or there is none.",
		parameters: obj({ reminder: ReminderId }),
		structuredOutputSchema: obj({ cancelled: bool() }),
		scope: "main",
		execute: async ({ reminder }, _api, context) =>
			answered({
				cancelled: await chord(
					async (ctx) => (await ctx.get(SessionReminders, {})).cancel({ reminder }, ctx),
					context,
				),
			}),
	});
}

/** `reminder` as the agents read it, its time in `zone`. */
function waiting({ reminder, dueAt: due, note }: Reminder, zone: string) {
	return { reminder, at: shown(due, zone), note };
}

/** The time zone of the machine Pi runs on. */
const HOME = Temporal.Now.timeZoneId();

// A Space's tools, offered to its own main agent alone. They are the model's own, not
// behind code mode, so each start is one call people see in the transcript.

import {
	arr,
	bool,
	described,
	int,
	invalid,
	type JsonValue,
	obj,
	opt,
	SessionId,
	str,
	ThingId,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { chord, raiseAsAgents } from "@earendil-works/pi-roam/v1/worker";
import { defineTool, getThingWith } from "@earendil-works/pi-roam/v1/worker/harness";
import {
	GOAL_MAX,
	INSTRUCTIONS_MAX,
	MessageApproval,
	NEXT_MAX,
	ScheduleId,
	type SpaceId,
	SpaceKind,
	START_TOOL,
	TASK_MAX,
	TITLE_MAX,
} from "./contract.ts";

const THREAD = described(SessionId, "The thread's id, from start_thread, a report or list_threads.");
const TITLE = described(str({ min: 1, max: TITLE_MAX }), "A few words that name the work, as people see it in lists.");
const TASK = described(
	str({ min: 1, max: TASK_MAX }),
	"The whole brief: the thread sees nothing of this conversation. The goal, what you know (paths, errors, links, " +
		"decisions), what is out of scope, and how it checks its work.",
);

const NEXT = opt(
	described(
		str({ min: 1, max: NEXT_MAX }),
		"Your own step once it reports, for yourself: only where you have one (start what builds on it, bring results " +
			"together, answer what the person asked you). You are woken for the report only with this; without it the person " +
			"just sees the report.",
	),
);

/** The tools of Space `space`. */
export function spaceTools(space: SpaceId) {
	/** The thing, opened for one call as the agents may now. */
	const open = (ctx: Parameters<Parameters<typeof chord>[0]>[0]) => getThingWith(SpaceKind, space, "coordinate", ctx);
	return [
		defineTool({
			name: START_TOOL,
			direct: true,
			scope: "main",
			description:
				"Starts a thread: a session of its own that does one piece of work in parallel and reports back here when " +
				"it finishes. In a git repository it gets its own worktree and branch. Answers at once: never wait or poll " +
				"for it.",
			parameters: obj({
				title: TITLE,
				task: TASK,
				model: opt(
					described(
						ModelChoice,
						"Only where the person asked for another model or it suits the task better: provider and model from " +
							"pi__providers__model_provider__models. Left out: the Space's.",
					),
				),
				worktree: opt(
					described(
						bool(),
						"false: it works in the Space's folder itself, for work that needs what isn't committed or changes nothing.",
					),
				),
				base: opt(
					described(str({ max: 200 }), "The branch or commit it starts from; left out: the default branch."),
				),
				next: NEXT,
				readOnly: opt(
					described(
						bool(),
						"true: it can look and report, and nothing else (enforced): research, a review, a diagnosis. Without " +
							"`base` it reads the Space's folder as it is, uncommitted changes too; with it, that branch.",
					),
				),
			}),
			execute: async (args, _api, context) => {
				const started = await chord(async (ctx) => (await open(ctx)).startThread(args, ctx), context);
				// The card opens it.
				return { ...said(started), details: { thread: started.thread as string } };
			},
		}),
		defineTool({
			name: "message_thread",
			direct: true,
			scope: "main",
			description:
				"Sends a thread more: a follow-up in its area, a correction, an answer. It reads it at its next step, or " +
				"starts again when idle; a resolved one reopens. It reports back when done.",
			parameters: obj({ thread: THREAD, message: str({ min: 1, max: TASK_MAX }), next: NEXT }),
			execute: async ({ thread, message, next }, api, context) => {
				const call = String(api.taskId);
				await chord(
					async (ctx) =>
						(await open(ctx)).messageThread(
							{ thread, message, call, ...(next === undefined ? {} : { next }) },
							ctx,
						),
					context,
				);
				return said({ sent: true });
			},
		}),
		defineTool({
			name: "read_thread",
			direct: true,
			scope: "main",
			description: "Reads where a thread stands and its newest final messages, whole.",
			parameters: obj({ thread: THREAD }),
			replay: "safe",
			execute: async (args, _api, context) =>
				said(await chord(async (ctx) => (await open(ctx)).readThread(args, ctx), context)),
		}),
		defineTool({
			name: "list_threads",
			direct: true,
			scope: "main",
			description:
				"Lists the Space's threads with their state, branch and pull request. waiting-for-person: a question or " +
				"an approval inside the thread, which only the person can answer there.",
			parameters: obj({ resolved: opt(described(bool(), "true: the resolved ones too.")) }),
			replay: "safe",
			execute: async (args, _api, context) =>
				said(await chord(async (ctx) => (await open(ctx)).listThreads(args, ctx), context)),
		}),
		defineTool({
			name: "stop_thread",
			direct: true,
			scope: "main",
			description: "Stops a thread's run. message_thread makes it go on.",
			parameters: obj({ thread: THREAD }),
			execute: async (args, _api, context) =>
				said(await chord(async (ctx) => (await open(ctx)).stopThread(args, ctx), context)),
		}),
		defineTool({
			name: "resolve_thread",
			direct: true,
			scope: "main",
			description:
				"Marks a thread done, once nothing is left for it or the person to do (its pull request merged, its answer " +
				"taken), or reopens it with `resolved: false`.",
			parameters: obj({ thread: THREAD, resolved: opt(bool()) }),
			execute: async ({ thread, resolved }, _api, context) => {
				await chord(
					async (ctx) => (await open(ctx)).resolveThread({ thread, resolved: resolved ?? true }, ctx),
					context,
				);
				return said({ resolved: resolved ?? true });
			},
		}),
		defineTool({
			name: "suggest_threads",
			direct: true,
			scope: "main",
			description:
				"Proposes threads without starting them: the person starts each with a click. For work they haven't asked " +
				"for, or where they want to decide first.",
			parameters: obj({ threads: arr(obj({ title: TITLE, task: TASK }), { min: 1, max: 10 }) }),
			execute: async (args, _api, context) =>
				said(await chord(async (ctx) => (await open(ctx)).suggest(args, ctx), context)),
		}),
		defineTool({
			name: "update_space",
			direct: true,
			scope: "main",
			description:
				"Changes the Space's goal or its instructions (the standing rules every thread gets; whole text, replacing " +
				"the old). Only when the person asks for it or agreed.",
			parameters: obj({
				goal: opt(str({ max: GOAL_MAX })),
				instructions: opt(str({ max: INSTRUCTIONS_MAX })),
			}),
			execute: async (args, _api, context) => {
				await chord(async (ctx) => (await open(ctx)).update(args, ctx), context);
				return said({ updated: true });
			},
		}),
		defineTool({
			name: "schedule_thread",
			direct: true,
			scope: "main",
			description:
				"Starts a thread with this task again and again, at a time of day on the given days. Only when the person " +
				"asked for repeated work. Say when it runs first.",
			parameters: obj({
				title: TITLE,
				task: TASK,
				time: described(str({ pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" }), "24-hour local time, as 09:00."),
				days: opt(
					described(arr(int({ min: 1, max: 7 }), { max: 7 }), "Monday 1 to Sunday 7; left out: every day."),
				),
				timezone: opt(
					described(
						str({ min: 1, max: 100 }),
						"The IANA zone of `time`; left out: the zone of the machine Pi runs on.",
					),
				),
			}),
			execute: async ({ days, timezone, ...rest }, _api, context) => {
				const asked = { ...rest, days: days ?? [], timezone: timezone ?? Temporal.Now.timeZoneId() };
				const made = await chord(async (ctx) => (await open(ctx)).schedule(asked, ctx), context);
				const first = Temporal.Instant.fromEpochMilliseconds(made.nextAt).toZonedDateTimeISO(made.timezone);
				return said({ schedule: made.schedule, first: first.toString({ smallestUnit: "minute" }) });
			},
		}),
		defineTool({
			name: "cancel_schedule",
			direct: true,
			scope: "main",
			description: "Removes a schedule (its id from the space section of your prompt, or schedule_thread).",
			parameters: obj({ schedule: ScheduleId }),
			execute: async (args, _api, context) =>
				said(await chord(async (ctx) => (await open(ctx)).cancelSchedule(args, ctx), context)),
		}),
		defineTool({
			name: "list_spaces",
			direct: true,
			scope: "main",
			description: "Lists the person's other Spaces, which message_space reaches.",
			parameters: obj({}),
			replay: "safe",
			execute: async (_args, _api, context) =>
				said(await chord(async (ctx) => (await open(ctx)).otherSpaces({}, ctx), context)),
		}),
		defineTool({
			name: "message_space",
			direct: true,
			scope: "main",
			description:
				"Sends a message to another Space: a decision, a question, work to hand over. Unless the " +
				"person allowed it for good, they are asked first and the message goes once they allow it: don't send it again.",
			parameters: obj({
				space: described(ThingId, "The other Space's id, from list_spaces."),
				message: str({ min: 1, max: TASK_MAX }),
			}),
			execute: async ({ space: to, message }, api, context) => {
				const call = String(api.taskId);
				const { sent, name } = await chord(
					async (ctx) => (await open(ctx)).messageSpace({ space: to, message, call }, ctx),
					context,
				);
				if (sent) return said({ sent: true });
				const input = { from: space as ThingId, to, toName: name.slice(0, 200), message };
				const { status } = await raiseAsAgents(
					MessageApproval,
					{ input, why: "This Space wants to message another of your Spaces." },
					context,
				);
				if (status !== "open") throw invalid("args", `spaces: the question to the person is ${status}`);
				return said({ sent: false, note: "The person was asked. Once they allow it, it is sent; you are told." });
			},
		}),
	];
}

/** A tool's answer as the model reads it. */
function said(value: JsonValue) {
	return { output: [{ type: "text" as const, text: JSON.stringify(value) }] };
}

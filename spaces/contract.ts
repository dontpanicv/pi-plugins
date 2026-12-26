// The plugin's kinds. A Space is a session with a space thing in it: its agent coordinates, and the thing holds the
// goal, the instructions, the threads' facts, the suggestions and the schedules. A thread is a session beside it with a
// thread thing in it, through which it reads its Space. Every other session has neither and is left alone. Data only.

import {
	arr,
	type Brand,
	bool,
	EpochMs,
	editor,
	type IdOf,
	int,
	method,
	nul,
	obj,
	oneOf,
	opt,
	PersonId,
	participant,
	Server,
	SessionId,
	type Static,
	str,
	ThingId,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import { GROUPS } from "./groups.ts";
import { messages } from "./messages.ts";
import { spacesPlugin } from "./plugin.ts";

/** The longest instructions (Claude's own limit). */
export const INSTRUCTIONS_MAX = 16_000;
export const GOAL_MAX = 500;
export const TITLE_MAX = 100;
export const TASK_MAX = 50_000;
export const NEXT_MAX = 2000;

/** The start screen that makes a Space, at the place it is made in. */
export const NewSpaceView = spacesPlugin.view("new");

/** The tool that starts a thread, whose calls the transcript draws. */
export const START_TOOL = "start_thread";

/** A thread's pull request as GitHub last said. */
export const PullRequest = obj({
	url: str(),
	number: int(),
	title: str(),
	state: oneOf("open", "merged", "closed"),
	draft: bool(),
	approved: bool(),
	/** Whether it merges by itself once it may (auto-merge, a merge queue). */
	autoMerge: bool(),
	checks: oneOf("none", "pending", "passing", "failing"),
	/** Its newest commit. */
	head: str(),
	/** Its newest comment or review; 0: none. */
	commentedAt: int({ min: 0 }),
});
export type PullRequest = Static<typeof PullRequest>;

/** Who started a thread: the Space, a person (a suggestion) or a schedule. */
export const StartedBy = oneOf("space", "person", "schedule");
export type StartedBy = Static<typeof StartedBy>;

/** A session's main run. */
export const Run = oneOf("idle", "busy", "failed", "stopped");

/** A thread as its session last stood, and what the Space knows of it. */
export const Thread = obj({
	thread: SessionId,
	title: str(),
	startedBy: StartedBy,
	createdAt: EpochMs,
	run: Run,
	/** Whether a question or an approval in it waits for a person. */
	asking: bool(),
	/** Its last input or answer. */
	touchedAt: int({ min: 0 }),
	/** Its branch, where it works in a git worktree of its own; else "". */
	branch: str(),
	/** When it was marked done; 0: it isn't. */
	resolvedAt: int({ min: 0 }),
	/** Its session is archived: it shows again once restored. */
	archived: bool(),
	pr: union([PullRequest, nul()]),
});
export type Thread = Static<typeof Thread>;

export type SuggestionId = Brand<string, "vojtech.spaces.suggestion">;
export const SuggestionId = str<SuggestionId>();

/** A thread the Space proposes: a person starts it or puts it away. */
export const Suggestion = obj({ suggestion: SuggestionId, title: str(), task: str() });
export type Suggestion = Static<typeof Suggestion>;

export type ScheduleId = Brand<string, "vojtech.spaces.schedule">;
export const ScheduleId = str<ScheduleId>();

/** Days of the week a schedule runs on, Monday 1 to Sunday 7. */
export const Days = arr(int({ min: 1, max: 7 }), { max: 7 });

/** A task that starts a thread again and again: at `time` in `timezone`, on `days` (none: every day). */
export const Schedule = obj({
	schedule: ScheduleId,
	title: str(),
	task: str(),
	time: str(),
	days: Days,
	timezone: str(),
	nextAt: EpochMs,
});
export type Schedule = Static<typeof Schedule>;

/** A file in the Space's files folder. */
export const SpaceFile = obj({ path: str(), size: int({ min: 0 }), changedAt: int({ min: 0 }) });
export type SpaceFile = Static<typeof SpaceFile>;

const NewThread = {
	title: str({ min: 1, max: TITLE_MAX }),
	task: str({ min: 1, max: TASK_MAX }),
};

const NewSchedule = obj({
	...NewThread,
	time: str({ pattern: "^([01]\\d|2[0-3]):[0-5]\\d$" }),
	days: Days,
	timezone: str({ min: 1, max: 100 }),
});

/** A thread as the Space's tools list it. */
export const ListedThread = obj({
	thread: SessionId,
	title: str(),
	state: oneOf("working", "waiting-for-person", "failed", "ready-for-review", "landing", "idle", "resolved"),
	branch: str(),
	pr: union([PullRequest, nul()]),
	lastActiveAt: EpochMs,
});
export type ListedThread = Static<typeof ListedThread>;

/** What a thread start answers: the session, and where it works. */
export const StartedThread = obj({ thread: SessionId, folder: str(), branch: str(), note: str() });
export type StartedThread = Static<typeof StartedThread>;

/** A Space's thing, in its session. Its methods name other Spaces by theirs. */
export const SpaceKind = spacesPlugin.thing("space", {
	version: 1,
	input: obj({ owner: PersonId }),
	state: {
		goal: str(),
		instructions: str(),
		/** What its threads run on; null: what the Space runs on. */
		threadModel: ModelChoiceOrNull,
		paused: bool(),
		/** Whether this Space and the owner's other ones may message each other. */
		linked: bool(),
		/** Whether threads hear of failing checks and new reviews on their pull requests. */
		watchesPrs: bool(),
		threads: arr(Thread),
		suggestions: arr(Suggestion),
		schedules: arr(Schedule),
		/** Where the Space's files are, on the machine Pi runs on. */
		filesFolder: str(),
	},
	methods: {
		// People's.
		startSuggestion: method(obj({ suggestion: SuggestionId }), StartedThread),
		dismissSuggestion: method(obj({ suggestion: SuggestionId })),
		resolve: method(obj({ thread: SessionId, resolved: bool() })),
		setGoal: method(obj({ goal: str({ max: GOAL_MAX }) })),
		setInstructions: method(obj({ instructions: str({ max: INSTRUCTIONS_MAX }) })),
		setThreadModel: method(obj({ model: ModelChoiceOrNull })),
		setPaused: method(obj({ paused: bool() })),
		setLinked: method(obj({ linked: bool() })),
		setWatchesPrs: method(obj({ watches: bool() })),
		unschedule: method(obj({ schedule: ScheduleId })),
		/** Sends an approved message to another Space; `always`: later ones go without asking. */
		allowMessage: method(obj({ space: ThingId, message: str({ min: 1, max: TASK_MAX }), always: bool() })),
		files: method(obj({}), arr(SpaceFile)),
		readFile: method(obj({ path: str({ min: 1, max: 4096 }) }), obj({ text: str(), cut: bool() })),
		// Its agent's.
		startThread: method(
			obj({
				...NewThread,
				model: opt(ModelChoice),
				worktree: opt(bool()),
				base: opt(str({ max: 200 })),
				/** What the Space does once it reports; left out, the report only shows. */
				next: opt(str({ max: NEXT_MAX })),
				/** It may look and report, and change nothing. */
				readOnly: opt(bool()),
			}),
			StartedThread,
		),
		messageThread: method(
			obj({
				thread: SessionId,
				message: str({ min: 1, max: TASK_MAX }),
				call: str(),
				next: opt(str({ max: NEXT_MAX })),
			}),
		),
		readThread: method(
			obj({ thread: SessionId }),
			obj({ info: ListedThread, answers: arr(obj({ text: str(), at: EpochMs })) }),
		),
		listThreads: method(obj({ resolved: opt(bool()) }), arr(ListedThread)),
		stopThread: method(obj({ thread: SessionId }), obj({ stopped: bool() })),
		resolveThread: method(obj({ thread: SessionId, resolved: bool() })),
		suggest: method(obj({ threads: arr(obj(NewThread), { min: 1, max: 10 }) }), arr(Suggestion)),
		update: method(obj({ goal: opt(str({ max: GOAL_MAX })), instructions: opt(str({ max: INSTRUCTIONS_MAX })) })),
		schedule: method(NewSchedule, Schedule),
		cancelSchedule: method(obj({ schedule: ScheduleId }), obj({ cancelled: bool() })),
		otherSpaces: method(obj({}), arr(obj({ space: ThingId, name: str(), goal: str() }))),
		/** Sends to another Space, or answers that a person must allow it first. */
		messageSpace: method(
			obj({ space: ThingId, message: str({ min: 1, max: TASK_MAX }), call: str() }),
			obj({ sent: bool(), name: str() }),
		),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: [
				"goal",
				"instructions",
				"threadModel",
				"paused",
				"linked",
				"watchesPrs",
				"threads",
				"suggestions",
				"schedules",
				"filesFolder",
				"files",
				"readFile",
			],
			atLeast: viewer,
		},
		steer: {
			label: messages.message("tickSteer"),
			for: "people",
			gives: ["read", "startSuggestion", "dismissSuggestion", "resolve", "allowMessage"],
			atLeast: participant,
		},
		edit: {
			label: messages.message("tickEdit"),
			for: "people",
			gives: [
				"read",
				"setGoal",
				"setInstructions",
				"setThreadModel",
				"setPaused",
				"setLinked",
				"setWatchesPrs",
				"unschedule",
			],
			atLeast: editor,
		},
		// The server takes only the agents of the session the thing lives in.
		coordinate: {
			label: messages.message("tickCoordinate"),
			for: "agents",
			gives: [
				"read",
				"startThread",
				"messageThread",
				"readThread",
				"listThreads",
				"stopThread",
				"resolveThread",
				"suggest",
				"update",
				"schedule",
				"cancelSchedule",
				"otherSpaces",
				"messageSpace",
			],
			atLeast: editor,
		},
	},
});

/** A space thing's id, which names its Space. */
export type SpaceId = IdOf<typeof SpaceKind>;
export const SpaceId = str<SpaceId>();

/** A thread's thing, in its session: its Space, as the thread's agent and its readers see it. */
export const ThreadKind = spacesPlugin.thing("thread", {
	version: 1,
	input: obj({}),
	state: {
		/** The Space's session; null: the Space is gone. */
		space: union([obj({ session: SessionId }), nul()]),
		goal: str(),
		instructions: str(),
		filesFolder: str(),
		branch: str(),
		/** Whether it may only look. */
		readOnly: bool(),
	},
	ticks: {
		read: {
			label: messages.message("tickThread"),
			gives: ["space", "goal", "instructions", "filesFolder", "branch", "readOnly"],
			atLeast: viewer,
		},
	},
});

/** A person's Spaces, and making a session one: for who may edit it; one that is a Space already stays as it is. */
export const Spaces = spacesPlugin.remote("spaces", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ person: PersonId }),
	state: {
		/** The person's own Spaces with their threads, for the sidebar. */
		graph: arr(obj({ session: SessionId, threads: arr(obj({ thread: SessionId, group: oneOf(...GROUPS) })) })),
	},
	methods: { open: method(obj({ session: SessionId })) },
});

/** A person allows (or not) a message from this Space to another one. */
export const MessageApproval = spacesPlugin.request("message", {
	version: 1,
	input: obj({ from: ThingId, to: ThingId, toName: str({ max: 200 }), message: str({ max: TASK_MAX }) }),
	answer: obj({}),
	raisedBy: "agents",
	workerRaise: true,
	answeredBy: { atLeast: participant },
	title: messages.message("approvalTitle"),
	describe: ({ toName, message }) => `${toName}: ${message.slice(0, 200)}`,
	waiting: "Waiting for a person to allow the message",
});

/** What a report in a Space carries for the page. */
export type ReportData = {
	readonly thread: SessionId;
	readonly title: string;
	readonly outcome: "finished" | "failed" | "stopped";
	readonly text: string;
};

/** A thread's report, as the Space's transcript draws it. */
export const Report = spacesPlugin.entry<ReportData>("report");

/** A thread thing's id. */
export type ThreadThingId = IdOf<typeof ThreadKind>;

// The plugin's kinds: a coordinated project (a workspace kind), and its coordinator thing, made with it and fixed in it,
// which holds the goal, the instructions, the threads' facts, the suggestions and the schedules. A project's threads are
// the sessions right below it other than its conversation. Data only: every facet imports it.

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
	SessionId,
	type Static,
	str,
	ThingId,
	union,
	viewer,
} from "@earendil-works/pi-roam/v1";
import type { MachineId } from "@earendil-works/pi-roam/v1/environments";
import { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { ModelChoiceOrNull, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { messages } from "./messages.ts";
import { projectsPlugin } from "./plugin.ts";

/** The longest project instructions (Claude's own limit). */
export const INSTRUCTIONS_MAX = 16_000;
export const GOAL_MAX = 500;
export const TITLE_MAX = 100;
export const TASK_MAX = 50_000;

/** A project's page: its conversation beside the Overview. */
export const ProjectPage = projectsPlugin.view("page");

/** What a new project is made from: the folder it works in and what starts it. */
export const ProjectInput = obj({
	folder: str({ min: 1, max: 4096 }),
	machine: opt(str<MachineId>({ min: 1, max: 200 })),
	model: opt(ModelChoiceOrNull),
	goal: opt(str({ max: GOAL_MAX })),
	/** Whether the coordinator takes a first turn by itself: a look around and a proposal. */
	explore: opt(bool()),
	private: opt(bool()),
});
export type ProjectInput = Static<typeof ProjectInput>;

/** A project: one conversation and the threads it starts. People make them. */
export const CoordinatedProject = projectsPlugin.workspace("project", {
	leaf: false,
	make: { atLeast: editor, for: "people" },
	input: ProjectInput,
	showsThings: true,
});

/** The sessions right in a project, the last touched first: its conversation and its threads. */
export const ProjectSessions = projectsPlugin.selection("sessions", {
	kinds: [SessionWorkspace],
	depth: "here",
	sort: [{ by: "touchedAt", dir: "desc" }],
});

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

/** Who started a thread: the coordinator, a person (a suggestion, a session of their own) or a schedule. */
export const StartedBy = oneOf("coordinator", "person", "schedule");
export type StartedBy = Static<typeof StartedBy>;

/** What the project knows of a thread besides what the session's own row says. */
export const Thread = obj({
	thread: SessionId,
	startedBy: StartedBy,
	createdAt: EpochMs,
	/** Its branch, where it works in a git worktree of its own; else "". */
	branch: str(),
	/** When it was marked done; 0: it isn't. */
	resolvedAt: int({ min: 0 }),
	pr: union([PullRequest, nul()]),
});
export type Thread = Static<typeof Thread>;

export type SuggestionId = Brand<string, "vojtech.projects.suggestion">;
export const SuggestionId = str<SuggestionId>();

/** A thread the coordinator proposes: a person starts it or puts it away. */
export const Suggestion = obj({ suggestion: SuggestionId, title: str(), task: str() });
export type Suggestion = Static<typeof Suggestion>;

export type ScheduleId = Brand<string, "vojtech.projects.schedule">;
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

/** A file in the project's files folder. */
export const ProjectFile = obj({ path: str(), size: int({ min: 0 }), changedAt: int({ min: 0 }) });
export type ProjectFile = Static<typeof ProjectFile>;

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

/** A thread as the coordinator's tools list it. */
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

/**
 * A project's coordinator thing: one per project, made and removed with it. Its methods name other projects by their
 * coordinator thing's id.
 */
export const CoordinatorKind = projectsPlugin.thing("coordinator", {
	version: 1,
	input: obj({ goal: str(), explore: bool(), owner: PersonId }),
	state: {
		goal: str(),
		instructions: str(),
		/** The project's conversation; null while it is made. */
		conversation: union([SessionId, nul()]),
		paused: bool(),
		/** Whether this project and the owner's other ones may message each other. */
		linked: bool(),
		/** Whether threads hear of failing checks and new reviews on their pull requests. */
		watchesPrs: bool(),
		threads: arr(Thread),
		suggestions: arr(Suggestion),
		schedules: arr(Schedule),
		/** Where the project's files are, on the machine Pi runs on. */
		filesFolder: str(),
	},
	methods: {
		// People's.
		startSuggestion: method(obj({ suggestion: SuggestionId }), StartedThread),
		dismissSuggestion: method(obj({ suggestion: SuggestionId })),
		resolve: method(obj({ thread: SessionId, resolved: bool() })),
		setGoal: method(obj({ goal: str({ max: GOAL_MAX }) })),
		setInstructions: method(obj({ instructions: str({ max: INSTRUCTIONS_MAX }) })),
		setPaused: method(obj({ paused: bool() })),
		setLinked: method(obj({ linked: bool() })),
		setWatchesPrs: method(obj({ watches: bool() })),
		unschedule: method(obj({ schedule: ScheduleId })),
		/** Sends an approved message to another project; `always`: later ones go without asking. */
		allowMessage: method(obj({ project: ThingId, message: str({ min: 1, max: TASK_MAX }), always: bool() })),
		files: method(obj({}), arr(ProjectFile)),
		readFile: method(obj({ path: str({ min: 1, max: 4096 }) }), obj({ text: str(), cut: bool() })),
		// The coordinator's.
		startThread: method(
			obj({ ...NewThread, model: opt(ModelChoice), worktree: opt(bool()), base: opt(str({ max: 200 })) }),
			StartedThread,
		),
		messageThread: method(obj({ thread: SessionId, message: str({ min: 1, max: TASK_MAX }), call: str() })),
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
		otherProjects: method(obj({}), arr(obj({ project: ThingId, name: str(), goal: str() }))),
		/** Sends to another project, or answers that a person must allow it first. */
		messageProject: method(
			obj({ project: ThingId, message: str({ min: 1, max: TASK_MAX }), call: str() }),
			obj({ sent: bool(), name: str() }),
		),
	},
	ticks: {
		read: {
			label: messages.message("tickRead"),
			gives: [
				"goal",
				"instructions",
				"conversation",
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
			gives: ["read", "setGoal", "setInstructions", "setPaused", "setLinked", "setWatchesPrs", "unschedule"],
			atLeast: editor,
		},
		// Given to the agents of every session in the project; the server takes only the conversation's own.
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
				"otherProjects",
				"messageProject",
			],
			atLeast: participant,
		},
	},
});

/** A coordinator thing's id, which names its project. */
export type CoordinatorId = IdOf<typeof CoordinatorKind>;
export const CoordinatorId = str<CoordinatorId>();

/** A person allows (or not) a message from this project to another one. */
export const MessageApproval = projectsPlugin.request("message", {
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

/** What a report in the project's conversation carries for the page. */
export type ReportData = {
	readonly thread: SessionId;
	readonly title: string;
	readonly outcome: "finished" | "failed" | "stopped";
	readonly text: string;
};

/** A thread's report, as the conversation's transcript draws it. */
export const Report = projectsPlugin.entry<ReportData>("report");

/** The tool that starts a thread, whose calls the transcript draws. */
export const START_TOOL = "start_thread";

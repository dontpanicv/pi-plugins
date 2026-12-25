// What the plugin keeps: a row per project, thread, suggestion and schedule, and the messages between projects a person
// allowed for good. It checks no caller.

import {
	arr,
	bool,
	EpochMs,
	epochNow,
	eq,
	type FacetHost,
	int,
	json,
	lte,
	method,
	nul,
	obj,
	opt,
	PersonId,
	type PiRoamPrincipal,
	queries,
	query,
	SessionId,
	type Static,
	str,
	type Tx,
	union,
	uuidv7,
	WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import {
	CoordinatorId,
	Days,
	PullRequest,
	Schedule,
	ScheduleId,
	StartedBy,
	Suggestion,
	SuggestionId,
	Thread,
} from "./contract.ts";
import { projectsPlugin } from "./plugin.ts";

/** The most threads a project's list shows, the newest first. */
const THREADS_SHOWN = 500;
const SUGGESTIONS_MAX = 30;
const SCHEDULES_MAX = 50;

const PROJECT = {
	project: CoordinatorId,
	workspace: WorkspaceId,
	/** The person who made it: threads are made for them. */
	owner: PersonId,
	/** Its conversation's session; "" until made. */
	conversation: str(),
	goal: str(),
	instructions: str(),
	paused: bool(),
	linked: bool(),
	watchesPrs: bool(),
	explore: bool(),
};
export const ProjectRow = obj(PROJECT);
export type ProjectRow = Static<typeof ProjectRow>;

const THREAD = {
	thread: SessionId,
	project: CoordinatorId,
	startedBy: StartedBy,
	createdAt: EpochMs,
	/** Its own worktree: branch, root and repository; "" where it works in the project's folder. */
	branch: str(),
	worktree: str(),
	repository: str(),
	resolvedAt: int(),
	/** The newest answer reported (its time), and the last failure or stop reported (its run and time). */
	reportedAt: int(),
	reportedEnd: str(),
	/** The address of a pull request it named. */
	prUrl: str(),
	/** The commit whose failed checks it was told of, and the newest comment it was told of. */
	checksTold: str(),
	commentsTold: int(),
};
export const ThreadRow = obj({ ...THREAD, pr: union([PullRequest, nul()]) });
export type ThreadRow = Static<typeof ThreadRow>;

const Projects = projectsPlugin.table("projects", { version: 1, columns: PROJECT, key: ["project"] });
const Threads = projectsPlugin.table("threads", {
	version: 1,
	columns: {
		...THREAD,
		startedBy: json(StartedBy, { version: 1 }),
		pr: json(union([PullRequest, nul()]), { version: 1 }),
	},
	key: ["thread"],
	indexes: { by_project: ["project", "createdAt"] },
});
const Suggestions = projectsPlugin.table("suggestions", {
	version: 1,
	columns: { suggestion: SuggestionId, project: CoordinatorId, title: str(), task: str() },
	key: ["suggestion"],
	indexes: { by_project: ["project", "suggestion"] },
});
const Schedules = projectsPlugin.table("schedules", {
	version: 1,
	columns: {
		schedule: ScheduleId,
		project: CoordinatorId,
		title: str(),
		task: str(),
		time: str(),
		days: json(Days, { version: 1 }),
		timezone: str(),
		nextAt: EpochMs,
	},
	key: ["schedule"],
	indexes: { by_project: ["project", "schedule"], by_next: ["nextAt"] },
});
const Allowed = projectsPlugin.table("allowed", {
	version: 1,
	columns: { from: CoordinatorId, to: CoordinatorId },
	key: ["from", "to"],
});

const InProject = obj({ project: CoordinatorId });
const DueSchedule = obj({
	project: CoordinatorId,
	schedule: ScheduleId,
	title: str(),
	task: str(),
	time: str(),
	days: Days,
	timezone: str(),
	nextAt: EpochMs,
});
export type DueSchedule = Static<typeof DueSchedule>;

export const ProjectsStore = projectsPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		projects: arr(ProjectRow),
		project: queries(ProjectRow, { one: InProject }),
		threads: queries(Thread, { of: InProject }),
		suggestions: queries(Suggestion, { of: InProject }),
		schedules: queries(Schedule, { of: InProject }),
		start: method(ProjectRow),
		remove: method(InProject),
		change: method(
			obj({
				project: CoordinatorId,
				set: obj({
					conversation: opt(str()),
					goal: opt(str()),
					instructions: opt(str()),
					paused: opt(bool()),
					linked: opt(bool()),
					watchesPrs: opt(bool()),
				}),
			}),
		),
		rows: method(InProject, arr(ThreadRow)),
		addThread: method(ThreadRow),
		/** Keeps a session found in a project as a thread, unless it is kept already. */
		adopt: method(ThreadRow),
		changeThread: method(
			obj({
				thread: SessionId,
				set: obj({
					resolvedAt: opt(int()),
					reportedAt: opt(int()),
					reportedEnd: opt(str()),
					prUrl: opt(str()),
					pr: opt(union([PullRequest, nul()])),
					checksTold: opt(str()),
					commentsTold: opt(int()),
				}),
			}),
		),
		/** Forgets a removed session; answers its row. */
		forgetThread: method(obj({ thread: SessionId }), union([ThreadRow, nul()])),
		suggest: method(
			obj({ project: CoordinatorId, threads: arr(obj({ title: str(), task: str() })) }),
			arr(Suggestion),
		),
		/** Takes a suggestion off the list; null: it is gone already. */
		takeSuggestion: method(obj({ project: CoordinatorId, suggestion: SuggestionId }), union([Suggestion, nul()])),
		schedule: method(
			obj({
				project: CoordinatorId,
				title: str(),
				task: str(),
				time: str(),
				days: Days,
				timezone: str(),
				nextAt: EpochMs,
			}),
			union([Schedule, nul()]),
		),
		unschedule: method(obj({ project: CoordinatorId, schedule: ScheduleId }), bool()),
		due: method(obj({ at: EpochMs }), arr(DueSchedule)),
		/** Moves a schedule on from `from`; false: another run moved it, or it is gone. */
		advance: method(obj({ schedule: ScheduleId, from: EpochMs, to: EpochMs }), bool()),
		allow: method(obj({ from: CoordinatorId, to: CoordinatorId })),
		allowed: method(obj({ from: CoordinatorId, to: CoordinatorId }), bool()),
		/** Clears every "always" to and from a project. */
		disallow: method(InProject),
	},
});

/** A new thread's row: nothing reported yet. */
export function newThread(row: Pick<ThreadRow, "thread" | "project" | "startedBy"> & Partial<ThreadRow>): ThreadRow {
	return {
		createdAt: epochNow(),
		branch: "",
		worktree: "",
		repository: "",
		resolvedAt: 0,
		reportedAt: 0,
		reportedEnd: "",
		prUrl: "",
		pr: null,
		checksTold: "",
		commentsTold: 0,
		...row,
	};
}

/** Serves `ProjectsStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(ProjectsStore, (_params, self) => {
		const projects = self.table(Projects);
		const threads = self.table(Threads);
		const suggestions = self.table(Suggestions);
		const schedules = self.table(Schedules);
		const allowed = self.table(Allowed);
		type In = { project: CoordinatorId };
		const threadsOf = ({ project }: In) =>
			query(Threads)
				.where((row) => eq(row.project, project))
				.orderBy((row) => row.createdAt, "desc");
		const suggestionsOf = ({ project }: In) =>
			query(Suggestions)
				.where((row) => eq(row.project, project))
				.orderBy((row) => row.suggestion);
		const schedulesOf = ({ project }: In) =>
			query(Schedules)
				.where((row) => eq(row.project, project))
				.orderBy((row) => row.schedule);
		const disallow = async (tx: Tx, project: CoordinatorId) => {
			const from = query(Allowed).where((row) => eq(row.from, project));
			const to = query(Allowed).where((row) => eq(row.to, project));
			for (const rows of [from, to])
				for (const row of (await tx.page(allowed, rows, 1000)).items)
					tx.delete(allowed, { from: row.from, to: row.to });
		};
		return {
			projects: self.query(projects, query(Projects), 1000),
			project: self.queries(
				projects,
				{ map: (row) => row, reads: Object.keys(PROJECT) as (keyof typeof PROJECT)[] },
				{ one: ({ project }: In) => query(Projects).where((row) => eq(row.project, project)) },
			),
			threads: self.queries(
				threads,
				{
					map: ({ thread, startedBy, createdAt, branch, resolvedAt, pr }) => ({
						thread,
						startedBy,
						createdAt,
						branch,
						resolvedAt,
						pr,
					}),
					reads: ["thread", "startedBy", "createdAt", "branch", "resolvedAt", "pr"],
				},
				{ of: threadsOf },
			),
			suggestions: self.queries(
				suggestions,
				{
					map: ({ suggestion, title, task }) => ({ suggestion, title, task }),
					reads: ["suggestion", "title", "task"],
				},
				{ of: suggestionsOf },
			),
			schedules: self.queries(
				schedules,
				{
					map: ({ project: _project, ...row }) => row,
					reads: ["schedule", "title", "task", "time", "days", "timezone", "nextAt"],
				},
				{ of: schedulesOf },
			),
			start: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(projects, row);
					return null;
				}, ctx),
			remove: ({ project }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(projects, { project });
					for (const { thread } of (await tx.page(threads, threadsOf({ project }), 10_000)).items)
						tx.delete(threads, { thread });
					for (const { suggestion } of (await tx.page(suggestions, suggestionsOf({ project }), 1000)).items)
						tx.delete(suggestions, { suggestion });
					for (const { schedule } of (await tx.page(schedules, schedulesOf({ project }), 1000)).items)
						tx.delete(schedules, { schedule });
					await disallow(tx, project);
					return null;
				}, ctx),
			change: ({ project, set }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(projects, { project })) !== undefined) tx.update(projects, { project }, set);
					return null;
				}, ctx),
			rows: ({ project }, ctx) =>
				self.tx(async (tx) => [...(await tx.page(threads, threadsOf({ project }), 10_000)).items], ctx),
			addThread: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(threads, row);
					return null;
				}, ctx),
			adopt: (row, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(threads, { thread: row.thread })) === undefined) tx.put(threads, row);
					return null;
				}, ctx),
			changeThread: ({ thread, set }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(threads, { thread })) !== undefined) tx.update(threads, { thread }, set);
					return null;
				}, ctx),
			forgetThread: ({ thread }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(threads, { thread });
					if (row === undefined) return null;
					tx.delete(threads, { thread });
					return row;
				}, ctx),
			suggest: ({ project, threads: asked }, ctx) =>
				self.tx(async (tx) => {
					const made = asked.map((one) => ({ suggestion: uuidv7() as SuggestionId, ...one }));
					for (const one of made) tx.put(suggestions, { project, ...one });
					// The oldest make room.
					const kept = (await tx.page(suggestions, suggestionsOf({ project }), 1000)).items;
					for (const { suggestion } of kept.slice(0, Math.max(0, kept.length - SUGGESTIONS_MAX)))
						tx.delete(suggestions, { suggestion });
					return made;
				}, ctx),
			takeSuggestion: ({ project, suggestion }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(suggestions, { suggestion });
					if (row === undefined || row.project !== project) return null;
					tx.delete(suggestions, { suggestion });
					return { suggestion, title: row.title, task: row.task };
				}, ctx),
			schedule: ({ project, ...row }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.page(schedules, schedulesOf({ project }), SCHEDULES_MAX)).items.length === SCHEDULES_MAX)
						return null;
					const made = { schedule: uuidv7() as ScheduleId, ...row };
					tx.put(schedules, { project, ...made });
					return made;
				}, ctx),
			unschedule: ({ project, schedule }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(schedules, { schedule }))?.project !== project) return false;
					tx.delete(schedules, { schedule });
					return true;
				}, ctx),
			due: ({ at }, ctx) =>
				self.tx(async (tx) => {
					const rows = query(Schedules)
						.where((row) => lte(row.nextAt, at))
						.orderBy((row) => row.nextAt);
					return [...(await tx.page(schedules, rows, 50)).items];
				}, ctx),
			advance: ({ schedule, from, to }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(schedules, { schedule }))?.nextAt !== from) return false;
					tx.update(schedules, { schedule }, { nextAt: to });
					return true;
				}, ctx),
			allow: (pair, ctx) =>
				self.tx(async (tx) => {
					tx.put(allowed, pair);
					return null;
				}, ctx),
			allowed: (pair, ctx) => self.tx(async (tx) => (await tx.get(allowed, pair)) !== undefined, ctx),
			disallow: ({ project }, ctx) =>
				self.tx(async (tx) => {
					await disallow(tx, project);
					return null;
				}, ctx),
		};
	});
}

/** The most rows a followed list of a project reads. */
export const SHOWN = { threads: THREADS_SHOWN, suggestions: SUGGESTIONS_MAX, schedules: SCHEDULES_MAX } as const;

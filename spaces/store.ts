// What the plugin keeps: a row per Space, thread, suggestion and schedule, and the Spaces a person
// allowed for good. It checks no caller.

import {
	arr,
	bool,
	EpochMs,
	epochNow,
	eq,
	evolveTable,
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
} from "@earendil-works/pi-roam/v1";
import { ModelChoiceOrNull } from "@earendil-works/pi-roam/v1/sessions";
import {
	Days,
	PullRequest,
	Run,
	Schedule,
	ScheduleId,
	SpaceId,
	StartedBy,
	Suggestion,
	SuggestionId,
	Thread,
} from "./contract.ts";
import { spacesPlugin } from "./plugin.ts";

/** The most threads a Space's list shows, the newest first. */
const THREADS_SHOWN = 500;
const SUGGESTIONS_MAX = 30;
/** The most threads the sidebar draws as branches. */
const GRAPH_THREADS = 1000;
const SCHEDULES_MAX = 50;

const SPACE = {
	space: SpaceId,
	/** The session it is. */
	session: SessionId,
	/** The person who made it: threads are made for them. */
	owner: PersonId,
	goal: str(),
	instructions: str(),
	paused: bool(),
	linked: bool(),
	watchesPrs: bool(),
};
export const SpaceRow = obj({ ...SPACE, threadModel: ModelChoiceOrNull });
export type SpaceRow = Static<typeof SpaceRow>;

const THREAD = {
	thread: SessionId,
	space: SpaceId,
	startedBy: StartedBy,
	createdAt: EpochMs,
	/** Its session as the engine last saw it. */
	title: str(),
	touchedAt: int(),
	asking: bool(),
	archived: bool(),
	/** Its own worktree: branch, root and repository; "" where it works in the Space's folder. */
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
export const ThreadRow = obj({
	...THREAD,
	/** What the Space does once it reports; "": its report only shows. */
	next: str(),
	/** Whether it may only look. */
	readOnly: bool(),
	run: Run,
	pr: union([PullRequest, nul()]),
});
export type ThreadRow = Static<typeof ThreadRow>;

const SpaceRows = spacesPlugin.table("spaces", {
	version: 1,
	columns: { ...SPACE, threadModel: json(ModelChoiceOrNull, { version: 1 }) },
	key: ["space"],
});
const ThreadsV1 = spacesPlugin.table("threads", {
	version: 1,
	columns: {
		...THREAD,
		startedBy: json(StartedBy, { version: 1 }),
		run: json(Run, { version: 1 }),
		pr: json(union([PullRequest, nul()]), { version: 1 }),
	},
	key: ["thread"],
	indexes: { by_space: ["space", "createdAt"] },
});
/** 2: what the Space does next, and read-only threads. */
const Threads = evolveTable(ThreadsV1, (t) =>
	t.add("next", str({ default: "" })).add("readOnly", bool({ default: false })),
);
const Suggestions = spacesPlugin.table("suggestions", {
	version: 1,
	columns: { suggestion: SuggestionId, space: SpaceId, title: str(), task: str() },
	key: ["suggestion"],
	indexes: { by_space: ["space", "suggestion"] },
});
const Schedules = spacesPlugin.table("schedules", {
	version: 1,
	columns: {
		schedule: ScheduleId,
		space: SpaceId,
		title: str(),
		task: str(),
		time: str(),
		days: json(Days, { version: 1 }),
		timezone: str(),
		nextAt: EpochMs,
	},
	key: ["schedule"],
	indexes: { by_space: ["space", "schedule"], by_next: ["nextAt"] },
});
const Allowed = spacesPlugin.table("allowed", {
	version: 1,
	columns: { from: SpaceId, to: SpaceId },
	key: ["from", "to"],
});

const InSpace = obj({ space: SpaceId });
/** What tells a thread's group. */
const STANDING = {
	thread: SessionId,
	run: Run,
	asking: bool(),
	resolvedAt: int(),
	pr: union([PullRequest, nul()]),
};
const DueSchedule = obj({
	space: SpaceId,
	schedule: ScheduleId,
	title: str(),
	task: str(),
	time: str(),
	days: Days,
	timezone: str(),
	nextAt: EpochMs,
});
export type DueSchedule = Static<typeof DueSchedule>;

export const SpacesStore = spacesPlugin.local("store", {
	version: 1,
	params: {},
	members: {
		spaces: arr(SpaceRow),
		space: queries(SpaceRow, { one: InSpace }),
		threads: queries(Thread, { of: InSpace }),
		/** Every thread not archived, the newest first. */
		everyThread: arr(obj({ space: SpaceId, ...STANDING })),
		/** The Space a thread is of, and what it may do. */
		thread: queries(obj({ space: SpaceId, branch: str(), readOnly: bool() }), { one: obj({ thread: SessionId }) }),
		suggestions: queries(Suggestion, { of: InSpace }),
		schedules: queries(Schedule, { of: InSpace }),
		start: method(SpaceRow),
		remove: method(InSpace),
		change: method(
			obj({
				space: SpaceId,
				set: obj({
					goal: opt(str()),
					instructions: opt(str()),
					threadModel: opt(ModelChoiceOrNull),
					paused: opt(bool()),
					linked: opt(bool()),
					watchesPrs: opt(bool()),
				}),
			}),
		),
		rows: method(InSpace, arr(ThreadRow)),
		addThread: method(ThreadRow),
		changeThread: method(
			obj({
				thread: SessionId,
				set: obj({
					title: opt(str()),
					asking: opt(bool()),
					run: opt(Run),
					touchedAt: opt(int()),
					archived: opt(bool()),
					next: opt(str()),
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
		suggest: method(obj({ space: SpaceId, threads: arr(obj({ title: str(), task: str() })) }), arr(Suggestion)),
		/** Takes a suggestion off the list; null: it is gone already. */
		takeSuggestion: method(obj({ space: SpaceId, suggestion: SuggestionId }), union([Suggestion, nul()])),
		schedule: method(
			obj({
				space: SpaceId,
				title: str(),
				task: str(),
				time: str(),
				days: Days,
				timezone: str(),
				nextAt: EpochMs,
			}),
			union([Schedule, nul()]),
		),
		unschedule: method(obj({ space: SpaceId, schedule: ScheduleId }), bool()),
		due: method(obj({ at: EpochMs }), arr(DueSchedule)),
		/** Moves a schedule on from `from`; false: another run moved it, or it is gone. */
		advance: method(obj({ schedule: ScheduleId, from: EpochMs, to: EpochMs }), bool()),
		allow: method(obj({ from: SpaceId, to: SpaceId })),
		allowed: method(obj({ from: SpaceId, to: SpaceId }), bool()),
		/** Clears every "always" to and from a Space. */
		disallow: method(InSpace),
	},
});

/** A new thread's row: nothing reported yet. */
export function newThread(row: Pick<ThreadRow, "thread" | "space" | "startedBy"> & Partial<ThreadRow>): ThreadRow {
	return {
		createdAt: epochNow(),
		title: "",
		asking: false,
		run: "busy",
		touchedAt: epochNow(),
		archived: false,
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
		next: "",
		readOnly: false,
		...row,
	};
}

/** Serves `SpacesStore` on `host`. */
export function serveStore(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(SpacesStore, (_params, self) => {
		const spaces = self.table(SpaceRows);
		const threads = self.table(Threads);
		const suggestions = self.table(Suggestions);
		const schedules = self.table(Schedules);
		const allowed = self.table(Allowed);
		type In = { space: SpaceId };
		const threadsOf = ({ space }: In) =>
			query(Threads)
				.where((row) => eq(row.space, space))
				.orderBy((row) => row.createdAt, "desc");
		const suggestionsOf = ({ space }: In) =>
			query(Suggestions)
				.where((row) => eq(row.space, space))
				.orderBy((row) => row.suggestion);
		const schedulesOf = ({ space }: In) =>
			query(Schedules)
				.where((row) => eq(row.space, space))
				.orderBy((row) => row.schedule);
		const disallow = async (tx: Tx, space: SpaceId) => {
			const from = query(Allowed).where((row) => eq(row.from, space));
			const to = query(Allowed).where((row) => eq(row.to, space));
			for (const rows of [from, to])
				for (const row of (await tx.page(allowed, rows, 1000)).items)
					tx.delete(allowed, { from: row.from, to: row.to });
		};
		return {
			spaces: self.query(spaces, query(SpaceRows), 1000),
			space: self.queries(
				spaces,
				{ map: (row) => row, reads: [...(Object.keys(SPACE) as (keyof typeof SPACE)[]), "threadModel"] },
				{ one: ({ space }: In) => query(SpaceRows).where((row) => eq(row.space, space)) },
			),
			threads: self.queries(
				threads,
				{
					map: ({
						thread,
						title,
						startedBy,
						createdAt,
						asking,
						run,
						touchedAt,
						branch,
						resolvedAt,
						archived,
						pr,
					}) => ({
						thread,
						title,
						startedBy,
						createdAt,
						asking,
						run,
						touchedAt,
						branch,
						resolvedAt,
						archived,
						pr,
					}),
					reads: [
						"thread",
						"title",
						"startedBy",
						"createdAt",
						"asking",
						"run",
						"touchedAt",
						"branch",
						"resolvedAt",
						"archived",
						"pr",
					],
				},
				{ of: threadsOf },
			),
			everyThread: self.derive(
				[
					self.query(
						threads,
						query(Threads)
							.where((row) => eq(row.archived, false))
							.orderBy((row) => row.thread, "desc"),
						GRAPH_THREADS,
					),
				],
				([rows]) =>
					rows.map(({ space, thread, run, asking, resolvedAt, pr }) => ({
						space,
						thread,
						run,
						asking,
						resolvedAt,
						pr,
					})),
			),
			thread: self.queries(
				threads,
				{
					map: ({ space, branch, readOnly }) => ({ space, branch, readOnly }),
					reads: ["space", "branch", "readOnly"],
				},
				{ one: ({ thread }: { thread: SessionId }) => query(Threads).where((row) => eq(row.thread, thread)) },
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
					map: ({ space: _space, ...row }) => row,
					reads: ["schedule", "title", "task", "time", "days", "timezone", "nextAt"],
				},
				{ of: schedulesOf },
			),
			start: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(spaces, row);
					return null;
				}, ctx),
			remove: ({ space }, ctx) =>
				self.tx(async (tx) => {
					tx.delete(spaces, { space });
					for (const { thread } of (await tx.page(threads, threadsOf({ space }), 10_000)).items)
						tx.delete(threads, { thread });
					for (const { suggestion } of (await tx.page(suggestions, suggestionsOf({ space }), 1000)).items)
						tx.delete(suggestions, { suggestion });
					for (const { schedule } of (await tx.page(schedules, schedulesOf({ space }), 1000)).items)
						tx.delete(schedules, { schedule });
					await disallow(tx, space);
					return null;
				}, ctx),
			change: ({ space, set }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(spaces, { space })) !== undefined) tx.update(spaces, { space }, set);
					return null;
				}, ctx),
			rows: ({ space }, ctx) =>
				self.tx(async (tx) => [...(await tx.page(threads, threadsOf({ space }), 10_000)).items], ctx),
			addThread: (row, ctx) =>
				self.tx(async (tx) => {
					tx.put(threads, row);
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
			suggest: ({ space, threads: asked }, ctx) =>
				self.tx(async (tx) => {
					const made = asked.map((one) => ({ suggestion: uuidv7() as SuggestionId, ...one }));
					for (const one of made) tx.put(suggestions, { space, ...one });
					// The oldest make room.
					const kept = (await tx.page(suggestions, suggestionsOf({ space }), 1000)).items;
					for (const { suggestion } of kept.slice(0, Math.max(0, kept.length - SUGGESTIONS_MAX)))
						tx.delete(suggestions, { suggestion });
					return made;
				}, ctx),
			takeSuggestion: ({ space, suggestion }, ctx) =>
				self.tx(async (tx) => {
					const row = await tx.get(suggestions, { suggestion });
					if (row === undefined || row.space !== space) return null;
					tx.delete(suggestions, { suggestion });
					return { suggestion, title: row.title, task: row.task };
				}, ctx),
			schedule: ({ space, ...row }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.page(schedules, schedulesOf({ space }), SCHEDULES_MAX)).items.length === SCHEDULES_MAX)
						return null;
					const made = { schedule: uuidv7() as ScheduleId, ...row };
					tx.put(schedules, { space, ...made });
					return made;
				}, ctx),
			unschedule: ({ space, schedule }, ctx) =>
				self.tx(async (tx) => {
					if ((await tx.get(schedules, { schedule }))?.space !== space) return false;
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
			disallow: ({ space }, ctx) =>
				self.tx(async (tx) => {
					await disallow(tx, space);
					return null;
				}, ctx),
		};
	});
}

/** The most rows a followed list of a Space reads. */
export const SHOWN = { threads: THREADS_SHOWN, suggestions: SUGGESTIONS_MAX, schedules: SCHEDULES_MAX } as const;

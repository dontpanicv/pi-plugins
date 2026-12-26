// The plugin on the server: the space thing and the thread thing for each caller, making a session a Space, and the
// clean-up. A Space's coordinating methods take the agents of its own session only.

import { mkdir } from "node:fs/promises";
import {
	allow,
	type Ctx,
	constant,
	contribute,
	defineFacet,
	deny,
	type EpochMs,
	epochNow,
	type FacetHost,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	sessionOf,
	type ThingId,
	ThingsList,
	until,
	Workspace,
} from "@earendil-works/pi-roam/v1";
import { makeThing, serveRequestTypes, serveSelections, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { MessageApproval, type SpaceId, SpaceKind, Spaces, type SuggestionId, ThreadKind } from "./contract.ts";
import { Engine, LiveSessions, mayEdit, serveEngine } from "./engine.ts";
import { spaceHome } from "./git.ts";
import { groupOf } from "./groups.ts";
import { spacesPlugin } from "./plugin.ts";
import { QuestionsAsked } from "./questions.ts";
import { SHOWN, SpacesStore, serveStore } from "./store.ts";
import { nextRun } from "./times.ts";

export default defineFacet((host, self) => {
	serveStore(host);
	serveEngine(host);
	serveSelections(host, [LiveSessions]);
	serveRequestTypes(self, [MessageApproval, QuestionsAsked]);
	serveSpaces(host);
	serveSpace(host);
	serveThread(host);
	self.contribute(SessionRemoved, async (thread, ctx) => {
		await (await ctx.get(Engine, {})).forget({ thread }, ctx);
	});
	// The engine works while the plugin is loaded, whoever looks.
	contribute(host, spacesPlugin.id("engine-running"), (part) => {
		part.get(Engine, {});
	});
});

/** `Spaces`: a person who may edit a session makes it a Space. */
function serveSpaces(host: FacetHost<PiRoamPrincipal>): void {
	host.serve(
		Spaces,
		(_params, _principal, { person }, self) => {
			const store = self.get(SpacesStore, {});
			return {
				graph: self.derive([store.spaces, store.everyThread], ([spaces, threads]) => {
					const bySpace = Map.groupBy(threads, ({ space }) => space);
					return spaces
						.filter(({ owner }) => owner === person)
						.map(({ space, session }) => ({
							session,
							threads: (bySpace.get(space) ?? []).map((row) => ({
								thread: row.thread,
								group: groupOf(row, row),
							})),
						}));
				}),
				open: async ({ session }, ctx) => {
					if (!(await mayEdit({ kind: "person", person }, session, ctx)))
						throw forbidden("spaces: making a session a Space needs Editor there");
					const place = await ctx.get(Workspace, { workspace: session });
					const { kind } = await until(place.info, () => true, ctx).finally(() => place.release());
					if (kind !== SessionWorkspace.name) throw invalid("args", "spaces: only a session becomes a Space");
					const lives = async (Kind: typeof SpaceKind | typeof ThreadKind) => {
						const own = await ctx.get(ThingsList, { workspace: session, kind: Kind.name, from: "" });
						const { rows } = await until(own.list, () => true, ctx).finally(() => own.release());
						return rows.some((row) => row.from === null);
					};
					if (await lives(SpaceKind)) return null;
					if (await lives(ThreadKind)) throw invalid("args", "spaces: a Space's thread is no Space of its own");
					await makeThing(
						await ctx.get(Things, {}),
						SpaceKind,
						{ workspace: session, name: "Space", input: { owner: person }, by: { kind: "person", person } },
						ctx,
					);
					return null;
				},
			};
		},
		{
			admit: (_params, principal) =>
				constant(
					principal.kind === "person" ? allow({ person: principal.person }) : deny("spaces: people make Spaces"),
				),
		},
	);
}

function serveSpace(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, SpaceKind, {
		implement: ({ thing: space, workspace, caller, self }) => {
			const store = self.get(SpacesStore, {});
			const engine = self.get(Engine, {});
			const row = self.liveQuery(store.space.one, { space }, { first: 1 });
			const threads = self.liveQuery(store.threads.of, { space }, { first: SHOWN.threads });
			const suggestions = self.liveQuery(store.suggestions.of, { space }, { first: SHOWN.suggestions });
			const schedules = self.liveQuery(store.schedules.of, { space }, { first: SHOWN.schedules });
			/** `fn` for the agents of the Space's own session, refused for any other caller. */
			const coordinating =
				<A, R>(fn: (args: A, ctx: Ctx<PiRoamPrincipal>) => Promise<R>) =>
				async (args: A, ctx: Ctx<PiRoamPrincipal>): Promise<R> => {
					if (caller.kind !== "agent" || caller.session !== sessionOf(workspace))
						throw forbidden("spaces: only the Space's own agent coordinates its threads");
					return fn(args, ctx);
				};
			const taking = async (suggestion: SuggestionId, ctx: Ctx<PiRoamPrincipal>) => {
				const taken = await store.takeSuggestion({ space, suggestion }, ctx);
				if (taken === null) throw invalid("args", "spaces: this suggestion was started or put away already");
				return taken;
			};
			return {
				goal: () => self.derive([row], ([{ rows }]) => rows[0]?.goal ?? ""),
				instructions: () => self.derive([row], ([{ rows }]) => rows[0]?.instructions ?? ""),
				threadModel: () => self.derive([row], ([{ rows }]) => rows[0]?.threadModel ?? null),
				paused: () => self.derive([row], ([{ rows }]) => rows[0]?.paused ?? false),
				linked: () => self.derive([row], ([{ rows }]) => rows[0]?.linked ?? false),
				watchesPrs: () => self.derive([row], ([{ rows }]) => rows[0]?.watchesPrs ?? false),
				threads: () => self.derive([threads], ([{ rows }]) => [...rows]),
				suggestions: () => self.derive([suggestions], ([{ rows }]) => [...rows]),
				schedules: () => self.derive([schedules], ([{ rows }]) => [...rows]),
				filesFolder: () => self.derive([row], () => spaceHome(space).files),
				files: (_args, ctx) => engine.files({ space }, ctx),
				readFile: ({ path }, ctx) => engine.readFile({ space, path }, ctx),
				// People's.
				startSuggestion: async ({ suggestion }, ctx) => {
					const { title, task } = await taking(suggestion, ctx);
					try {
						return await engine.startThread({ space, title, task, startedBy: "person" }, ctx);
					} catch (error) {
						await store.suggest({ space, threads: [{ title, task }] }, ctx);
						throw error;
					}
				},
				dismissSuggestion: async (args, ctx) => {
					await store.takeSuggestion({ space, ...args }, ctx);
					return null;
				},
				resolve: (args, ctx) => engine.resolve({ space, ...args }, ctx),
				allowMessage: async ({ space: other, message, always }, ctx) => {
					if (caller.kind !== "person") throw forbidden("spaces: a person allows a message");
					const call = crypto.randomUUID();
					const by = caller.person;
					await engine.messageSpace({ space, to: named(other), message, call, by, always }, ctx);
					return null;
				},
				setGoal: ({ goal }, ctx) => store.change({ space, set: { goal: goal.trim() } }, ctx),
				setInstructions: ({ instructions }, ctx) => store.change({ space, set: { instructions } }, ctx),
				setThreadModel: ({ model }, ctx) => store.change({ space, set: { threadModel: model } }, ctx),
				setPaused: ({ paused }, ctx) => engine.setPaused({ space, paused }, ctx),
				setLinked: async ({ linked }, ctx) => {
					await store.change({ space, set: { linked } }, ctx);
					if (!linked) await store.disallow({ space }, ctx);
					return null;
				},
				setWatchesPrs: ({ watches }, ctx) => store.change({ space, set: { watchesPrs: watches } }, ctx),
				unschedule: async ({ schedule }, ctx) => {
					await store.unschedule({ space, schedule }, ctx);
					return null;
				},
				// Its agent's.
				startThread: coordinating((args, ctx) => engine.startThread({ space, startedBy: "space", ...args }, ctx)),
				messageThread: coordinating((args, ctx) => engine.messageThread({ space, ...args }, ctx)),
				readThread: coordinating((args, ctx) => engine.readThread({ space, ...args }, ctx)),
				listThreads: coordinating(({ resolved }, ctx) =>
					engine.listThreads({ space, resolved: resolved ?? false }, ctx),
				),
				stopThread: coordinating((args, ctx) => engine.stopThread({ space, ...args }, ctx)),
				resolveThread: coordinating((args, ctx) => engine.resolve({ space, ...args }, ctx)),
				suggest: coordinating((args, ctx) => store.suggest({ space, ...args }, ctx)),
				update: coordinating((set, ctx) => store.change({ space, set }, ctx)),
				schedule: coordinating(async (asked, ctx) => {
					const made = await store.schedule({ space, ...asked, nextAt: firstRun(asked) }, ctx);
					if (made === null) throw forbidden("spaces: too many schedules: remove some first");
					await engine.scheduled({}, ctx);
					return made;
				}),
				cancelSchedule: coordinating(async ({ schedule }, ctx) => ({
					cancelled: await store.unschedule({ space, schedule }, ctx),
				})),
				otherSpaces: coordinating((_args, ctx) => engine.others({ space }, ctx)),
				messageSpace: coordinating(({ space: other, message, call }, ctx) =>
					engine.messageSpace({ space, to: named(other), message, call }, ctx),
				),
			};
		},
		making: async ({ thing: space, workspace, input }, ctx) => {
			await (await ctx.get(SpacesStore, {})).start(
				{
					space,
					session: sessionOf(workspace),
					owner: input.owner,
					goal: "",
					instructions: "",
					threadModel: null,
					paused: false,
					linked: true,
					watchesPrs: true,
				},
				ctx,
			);
		},
		made: async ({ thing: space }) => {
			await mkdir(spaceHome(space).files, { recursive: true });
		},
		deleted: async (space, ctx) => {
			await (await ctx.get(SpacesStore, {})).remove({ space }, ctx);
		},
	});
}

/** A thread's thing: what its session reads of its Space. Its row is the store's, by its session. */
function serveThread(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, ThreadKind, {
		implement: ({ workspace, self }) => {
			const store = self.get(SpacesStore, {});
			const own = self.liveQuery(store.thread.one, { thread: sessionOf(workspace) }, { first: 1 });
			const space = self.derive(
				[own, store.spaces],
				([{ rows }, spaces]) => spaces.find((one) => one.space === rows[0]?.space) ?? null,
			);
			return {
				space: () => self.derive([space], ([one]) => (one === null ? null : { session: one.session })),
				goal: () => self.derive([space], ([one]) => one?.goal ?? ""),
				instructions: () => self.derive([space], ([one]) => one?.instructions ?? ""),
				filesFolder: () => self.derive([space], ([one]) => (one === null ? "" : spaceHome(one.space).files)),
				branch: () => self.derive([own], ([{ rows }]) => rows[0]?.branch ?? ""),
				readOnly: () => self.derive([own], ([{ rows }]) => rows[0]?.readOnly ?? false),
			};
		},
	});
}

/** Another Space as a caller named it: the engine refuses an id that is no Space's. */
function named(space: ThingId): SpaceId {
	return space as SpaceId;
}

/** When a new schedule runs first; refused for a time zone nobody knows. */
function firstRun(asked: { time: string; days: readonly number[]; timezone: string }): EpochMs {
	try {
		return nextRun(asked, epochNow()) as EpochMs;
	} catch {
		throw invalid("args", `spaces: "${asked.timezone}" is no IANA time zone`);
	}
}

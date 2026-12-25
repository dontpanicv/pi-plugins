// The plugin on the server: the project workspace kind (made with its session defaults and its coordinator thing), the
// coordinator thing for each caller, and the session clean-up. The coordinator's methods take the agents of the
// project's own conversation only: every other session there holds the thing too, for the project's context.

import { mkdir } from "node:fs/promises";
import {
	type Ctx,
	contribute,
	defineFacet,
	type EpochMs,
	epochNow,
	type FacetHost,
	forbidden,
	invalid,
	type PiRoamPrincipal,
	type SessionId,
	type ThingId,
	until,
} from "@earendil-works/pi-roam/v1";
import { type MachineId, ThisDevice } from "@earendil-works/pi-roam/v1/environments";
import {
	callerOf,
	OneThing,
	type Requirement,
	serveRequestTypes,
	serveSelections,
	Things,
	thingServer,
	workspaceServer,
} from "@earendil-works/pi-roam/v1/server";
import {
	checkMachine,
	machineAnswer,
	machineTick,
	placedLocation,
} from "@earendil-works/pi-roam/v1/server/environments";
import { modelOfferedCheck, nearestDefaults, SessionRemoved } from "@earendil-works/pi-roam/v1/server/sessions";
import { type SessionDefaults, SessionDefaultsKind } from "@earendil-works/pi-roam/v1/sessions";
import {
	CoordinatedProject,
	type CoordinatorId,
	CoordinatorKind,
	MessageApproval,
	ProjectSessions,
	type SuggestionId,
} from "./contract.ts";
import { Engine, serveEngine } from "./engine.ts";
import { projectHome } from "./git.ts";
import { projectsPlugin } from "./plugin.ts";
import { ProjectsStore, SHOWN, serveStore } from "./store.ts";
import { nextRun } from "./times.ts";

export default defineFacet((host, self) => {
	serveStore(host);
	serveEngine(host);
	serveSelections(host, [ProjectSessions]);
	serveRequestTypes(self, [MessageApproval]);
	serveProject(host);
	serveCoordinator(host);
	self.contribute(SessionRemoved, async (thread, ctx) => {
		await (await ctx.get(Engine, {})).forget({ thread }, ctx);
	});
	// The engine works while the plugin is loaded, whoever looks.
	contribute(host, projectsPlugin.id("engine-running"), (part) => {
		part.get(Engine, {});
	});
});

/** The project workspace kind: its sessions start in its folder, on its model, as in one of Pi's own projects. */
function serveProject(host: FacetHost<PiRoamPrincipal>): void {
	workspaceServer(host, CoordinatedProject, {
		making: async ({ parent, input, by }, ctx) => {
			if (by.kind !== "person") throw forbidden("projects: a person makes a project");
			const above = await nearestDefaults(parent, ctx);
			const machine = input.machine ?? (await thisDevice(ctx));
			const caller = callerOf(by);
			checkMachine(machine, caller, await machineAnswer(await ctx.get(Things, {}), parent, machine, caller, ctx));
			const tick = machineTick(caller);
			const model = input.model !== undefined ? input.model : above.model;
			const requires: Requirement[] = [
				...(tick === undefined
					? []
					: [{ kind: "answer", workspace: parent, thing: machine, caller, tick } satisfies Requirement]),
				...(model === null ? [] : [modelOfferedCheck(parent, model)]),
			];
			const defaults: SessionDefaults = {
				model,
				location: {
					kind: "folder",
					location: await placedLocation(parent, { machine, folder: input.folder }, ctx),
				},
				shared: true,
				opensWith: null,
			};
			return {
				private: input.private ?? false,
				requires,
				things: [
					{ kind: SessionDefaultsKind, name: "Session defaults", input: { defaults }, fixed: true },
					{
						kind: CoordinatorKind,
						name: "Project",
						input: { goal: input.goal?.trim() ?? "", explore: input.explore ?? true, owner: by.person },
						fixed: true,
					},
				],
			};
		},
	});
}

function serveCoordinator(host: FacetHost<PiRoamPrincipal>): void {
	thingServer(host, CoordinatorKind, {
		implement: ({ thing: project, caller, self }) => {
			const store = self.get(ProjectsStore, {});
			const engine = self.get(Engine, {});
			const row = self.liveQuery(store.project.one, { project }, { first: 1 });
			const threads = self.liveQuery(store.threads.of, { project }, { first: SHOWN.threads });
			const suggestions = self.liveQuery(store.suggestions.of, { project }, { first: SHOWN.suggestions });
			const schedules = self.liveQuery(store.schedules.of, { project }, { first: SHOWN.schedules });
			/** Refuses any caller but the agents of the project's conversation. */
			const coordinating = async (ctx: Ctx<PiRoamPrincipal>) => {
				const now = (await until(store.projects, () => true, ctx)).find((one) => one.project === project);
				if (caller.kind !== "agent" || now === undefined || now.conversation !== caller.session)
					throw forbidden("projects: only the project's conversation coordinates its threads");
			};
			const taking = async (suggestion: SuggestionId, ctx: Ctx<PiRoamPrincipal>) => {
				const taken = await store.takeSuggestion({ project, suggestion }, ctx);
				if (taken === null) throw invalid("args", "projects: this suggestion was started or put away already");
				return taken;
			};
			return {
				goal: () => self.derive([row], ([{ rows }]) => rows[0]?.goal ?? ""),
				instructions: () => self.derive([row], ([{ rows }]) => rows[0]?.instructions ?? ""),
				conversation: () =>
					self.derive([row], ([{ rows }]) => {
						const session = rows[0]?.conversation ?? "";
						return session === "" ? null : (session as SessionId);
					}),
				paused: () => self.derive([row], ([{ rows }]) => rows[0]?.paused ?? false),
				linked: () => self.derive([row], ([{ rows }]) => rows[0]?.linked ?? false),
				watchesPrs: () => self.derive([row], ([{ rows }]) => rows[0]?.watchesPrs ?? false),
				threads: () => self.derive([threads], ([{ rows }]) => [...rows]),
				suggestions: () => self.derive([suggestions], ([{ rows }]) => [...rows]),
				schedules: () => self.derive([schedules], ([{ rows }]) => [...rows]),
				filesFolder: () => self.derive([row], () => projectHome(project).files),
				files: (_args, ctx) => engine.files({ project }, ctx),
				readFile: ({ path }, ctx) => engine.readFile({ project, path }, ctx),
				// People's.
				startSuggestion: async ({ suggestion }, ctx) => {
					const { title, task } = await taking(suggestion, ctx);
					try {
						return await engine.startThread({ project, title, task, startedBy: "person" }, ctx);
					} catch (error) {
						await store.suggest({ project, threads: [{ title, task }] }, ctx);
						throw error;
					}
				},
				dismissSuggestion: async (args, ctx) => {
					await store.takeSuggestion({ project, ...args }, ctx);
					return null;
				},
				resolve: (args, ctx) => engine.resolve({ project, ...args }, ctx),
				allowMessage: async ({ project: other, message, always }, ctx) => {
					if (caller.kind !== "person") throw forbidden("projects: a person allows a message");
					const call = crypto.randomUUID();
					await engine.messageProject(
						{ project, to: named(other), message, call, by: caller.person, always },
						ctx,
					);
					return null;
				},
				setGoal: ({ goal }, ctx) => store.change({ project, set: { goal: goal.trim() } }, ctx),
				setInstructions: ({ instructions }, ctx) => store.change({ project, set: { instructions } }, ctx),
				setPaused: ({ paused }, ctx) => engine.setPaused({ project, paused }, ctx),
				setLinked: async ({ linked }, ctx) => {
					await store.change({ project, set: { linked } }, ctx);
					if (!linked) await store.disallow({ project }, ctx);
					return null;
				},
				setWatchesPrs: ({ watches }, ctx) => store.change({ project, set: { watchesPrs: watches } }, ctx),
				unschedule: async ({ schedule }, ctx) => {
					await store.unschedule({ project, schedule }, ctx);
					return null;
				},
				// The coordinator's.
				startThread: async (args, ctx) => {
					await coordinating(ctx);
					return engine.startThread({ project, startedBy: "coordinator", ...args }, ctx);
				},
				messageThread: async (args, ctx) => {
					await coordinating(ctx);
					return engine.messageThread({ project, ...args }, ctx);
				},
				readThread: async (args, ctx) => {
					await coordinating(ctx);
					return engine.readThread({ project, ...args }, ctx);
				},
				listThreads: async ({ resolved }, ctx) => {
					await coordinating(ctx);
					return engine.listThreads({ project, resolved: resolved ?? false }, ctx);
				},
				stopThread: async (args, ctx) => {
					await coordinating(ctx);
					return engine.stopThread({ project, ...args }, ctx);
				},
				resolveThread: async (args, ctx) => {
					await coordinating(ctx);
					return engine.resolve({ project, ...args }, ctx);
				},
				suggest: async (args, ctx) => {
					await coordinating(ctx);
					return store.suggest({ project, ...args }, ctx);
				},
				update: async (set, ctx) => {
					await coordinating(ctx);
					return store.change({ project, set }, ctx);
				},
				schedule: async (asked, ctx) => {
					await coordinating(ctx);
					const made = await store.schedule({ project, ...asked, nextAt: firstRun(asked) }, ctx);
					if (made === null) throw forbidden("projects: too many schedules: remove some first");
					await engine.scheduled({}, ctx);
					return made;
				},
				cancelSchedule: async ({ schedule }, ctx) => {
					await coordinating(ctx);
					return { cancelled: await store.unschedule({ project, schedule }, ctx) };
				},
				otherProjects: async (_args, ctx) => {
					await coordinating(ctx);
					return engine.others({ project }, ctx);
				},
				messageProject: async ({ project: other, message, call }, ctx) => {
					await coordinating(ctx);
					return engine.messageProject({ project, to: named(other), message, call }, ctx);
				},
			};
		},
		making: async ({ thing: project, workspace, input }, ctx) => {
			await (await ctx.get(ProjectsStore, {})).start(
				{
					project,
					workspace,
					owner: input.owner,
					conversation: "",
					goal: input.goal,
					instructions: "",
					paused: false,
					linked: true,
					watchesPrs: true,
					explore: input.explore,
				},
				ctx,
			);
		},
		made: async ({ thing: project }, ctx) => {
			await mkdir(projectHome(project).files, { recursive: true });
			await (await ctx.get(Engine, {})).open({ project }, ctx);
		},
		deleted: async (project, ctx) => {
			await (await ctx.get(ProjectsStore, {})).remove({ project }, ctx);
		},
	});
}

/** Another project as a caller named it: the engine refuses an id that is no project's. */
function named(project: ThingId): CoordinatorId {
	return project as CoordinatorId;
}

/** When a new schedule runs first; refused for a time zone nobody knows. */
function firstRun(asked: { time: string; days: readonly number[]; timezone: string }): EpochMs {
	try {
		return nextRun(asked, epochNow()) as EpochMs;
	} catch {
		throw invalid("args", `projects: "${asked.timezone}" is no IANA time zone`);
	}
}

/** This device's machine, refused when there is none. */
async function thisDevice(ctx: Ctx<PiRoamPrincipal>): Promise<MachineId> {
	const device = (await ctx.get(OneThing, { kind: ThisDevice.name })).thing.value;
	if (device === "") throw forbidden("projects: no machine for the project");
	// This device's one thing implements the machine interface.
	return device as MachineId;
}

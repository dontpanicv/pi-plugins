// The memory on the server: the kind over its store, its switch, and `SessionMemory`, through which each session's worker
// has its place's memory made. The place is the workspace right above the session, whatever its kind (a project, Pi,
// another plugin's), read here and never told by the worker.

import {
	allow,
	bool,
	type Ctx,
	constant,
	defineFacet,
	deny,
	forbidden,
	invalid,
	NO_TIME,
	type PiRoamPrincipal,
	type SessionId,
	until,
	Workspace,
	type WorkspaceId,
} from "@earendil-works/pi-roam/v1";
import { callerKey, makeThing, ServerRuntime, Things, thingServer } from "@earendil-works/pi-roam/v1/server";
import { FILES_MAX } from "./commands.ts";
import { type MemoryId, MemoryKind } from "./contract.ts";
import { loadedIndex } from "./index-file.ts";
import { PlaceMemories, SessionMemory } from "./own.ts";
import { INDEX } from "./paths.ts";
import { memoryPlugin } from "./plugin.ts";
import { MemoryStore, serveStore } from "./store.ts";

/** Whether the agents have a memory, a value per thing. */
const Enabled = memoryPlugin.thingValue(MemoryKind, "enabled", { version: 1, schema: bool(), empty: true });

export default defineFacet((host) => {
	serveStore(host);
	thingServer(host, MemoryKind, {
		values: [Enabled],
		implement: ({ thing: memory, caller, self }) => {
			const store = self.get(MemoryStore, {});
			const enabled = Enabled.at(self, memory);
			const session = caller.kind === "agent" ? { session: caller.session } : {};
			const checkOn = () => {
				if (!enabled.value.value) throw invalid("args", "memory: it is switched off here: a person did that");
			};
			return {
				enabled: () => self.derive([enabled.value], ([on]) => on),
				index: () =>
					self.derive([self.liveQuery(store.texts.one, { memory, path: INDEX }, { first: 1 })], ([{ rows }]) =>
						loadedIndex(rows[0]?.text ?? ""),
					),
				files: () =>
					self.derive(
						[self.liveQuery(store.files.ofMemory, { memory }, { first: FILES_MAX + 1 })],
						([{ rows }]) => [
							rows.find(({ path }) => path === INDEX) ?? { path: INDEX, bytes: 0, rev: "", updatedAt: NO_TIME },
							...rows.filter(({ path }) => path !== INDEX),
						],
					),
				view: async (command, ctx) => {
					checkOn();
					return store.run({ memory, command, ...session }, ctx);
				},
				run: async (command, ctx) => {
					checkOn();
					return store.run({ memory, command, ...session }, ctx);
				},
				readFile: ({ path }, ctx) => store.read({ memory, path }, ctx),
				saveFile: (args, ctx) => store.save({ memory, ...args }, ctx),
				deleteFile: ({ path }, ctx) => store.remove({ memory, path }, ctx),
				setEnabled: async ({ enabled: on }, ctx) => {
					await enabled.update(() => on, ctx);
					return null;
				},
			};
		},
		deleted: async (memory, ctx) => {
			await (await ctx.get(MemoryStore, {})).clear({ memory }, ctx);
		},
	});
	host.serve(
		SessionMemory,
		(_params, _principal, { session }, self) => {
			const runtime = self.registry(ServerRuntime);
			return {
				// As the server: a session's agents make nothing in the place above them.
				ensure: (_args, ctx) => runtime.value.host.root((root) => ensured(session, root), ctx),
			};
		},
		{ admit: workerOnly },
	);
	host.serve(
		PlaceMemories,
		(_params, _principal, { session }, self) => {
			const runtime = self.registry(ServerRuntime);
			return {
				ensure: ({ workspace }, ctx) =>
					runtime.value.host.root(async (root) => {
						if (!(await adminAt(session, workspace, root)))
							throw forbidden(`memory: making one in ${workspace} needs Admin there (${ROLE_FIX})`);
						return { memory: await memoryIn(workspace, root) };
					}, ctx),
			};
		},
		{ admit: workerOnly },
	);
});

/** Admits a session's worker with its session, nobody else. */
function workerOnly(_params: object, principal: PiRoamPrincipal) {
	return constant(
		principal.kind === "worker" ? allow({ session: principal.session }) : deny("memory: a session's agents only"),
	);
}

/** What an agent without the role is told to do. */
const ROLE_FIX = "pi__things__workspace__ask_elevation asks for it";

/** Whether `session`'s agents are Admin at `workspace` now: Share is Admin's alone. */
async function adminAt(session: SessionId, workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<boolean> {
	const things = await ctx.get(Things, {});
	const at = { workspace, thing: workspace, callerKey: callerKey({ kind: "worker", session }) };
	return (await things.answerOf(at, ctx))?.ticks.includes("share") === true;
}

/**
 * The memory of place `workspace`, made when it has none. Its id comes from the place's (`key`), so any number of
 * sessions starting at once find or make the same one, and a deleted one comes back empty.
 */
async function memoryIn(workspace: WorkspaceId, ctx: Ctx<PiRoamPrincipal>): Promise<MemoryId> {
	const by = { kind: "plugin", plugin: memoryPlugin.name } as const;
	const made = { workspace, name: "Memory", input: {}, key: workspace, by };
	return (await makeThing(await ctx.get(Things, {}), MemoryKind, made, ctx)).thing;
}

/** The memory of the place right above `session` (`memoryIn`), and whether its agents have it. */
async function ensured(session: SessionId, ctx: Ctx<PiRoamPrincipal>): Promise<{ memory: MemoryId; given: boolean }> {
	const { parent } = await until((await ctx.get(Workspace, { workspace: session })).info, () => true, ctx);
	if (parent === null) throw invalid("args", `memory: ${session} has no place above it`);
	const memory = await memoryIn(parent, ctx);
	const answer = await (await ctx.get(Things, {})).answerOf(
		{ workspace: session, thing: memory, callerKey: callerKey({ kind: "worker", session }) },
		ctx,
	);
	return { memory, given: answer?.ticks.includes("read") === true };
}

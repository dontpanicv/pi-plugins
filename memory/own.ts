// What the plugin's own facets share: the server object a session's worker has its place's memory made through, and the
// tool's name.

import { bool, method, obj, Server, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import { MemoryId } from "./contract.ts";
import { memoryPlugin } from "./plugin.ts";

/** The agents' tool, named as Claude's own. */
export const MEMORY_TOOL = "memory";

/** The memory of the place the calling session sits in (its worker only). */
export const SessionMemory = memoryPlugin.remote("session-memory", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: {
		/**
		 * The memory of the place right above the session, made when it has none; `given`: whether the session's agents
		 * have it there (not where it is disabled for the session).
		 */
		ensure: method(obj({}), obj({ memory: MemoryId, given: bool() })),
	},
});

/**
 * The memories of places the calling session's agents are Admin in, its own among them or not (its worker only): what
 * lets an agent a person gave that role bring notes into them.
 */
export const PlaceMemories = memoryPlugin.remote("place-memories", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: {
		/** The memory of place `workspace`, made when it has none; refused without Admin there. */
		ensure: method(obj({ workspace: WorkspaceId }), obj({ memory: MemoryId })),
	},
});

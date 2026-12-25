// What the plugin's own facets share: the server object a session's worker has its place's memory made through, and the
// tool's name.

import { bool, method, obj, Server, SessionId } from "@earendil-works/pi-roam/v1";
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

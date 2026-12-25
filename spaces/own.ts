// What the plugin's server asks a session's worker.

import { bool, method, obj, Session, SessionId } from "@earendil-works/pi-roam/v1";
import { spacesPlugin } from "./plugin.ts";

/** Whether a question or an approval in a session waits for a person: only its own worker may list them. */
export const Asking = spacesPlugin.remote("asking", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	state: {},
	methods: { now: method(obj({}), bool()) },
});

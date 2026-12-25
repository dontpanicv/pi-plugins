// What the plugin's server asks a session's worker for.

import { bool, method, obj, Session, SessionId, str } from "@earendil-works/pi-roam/v1";
import { spacesPlugin } from "./plugin.ts";

/** A Space's or a thread's worker, for the server alone. */
export const SessionWorker = spacesPlugin.remote("session-worker", {
	version: 1,
	params: { session: SessionId },
	hostAddress: ({ session }) => Session({ session }),
	admission: obj({}),
	state: {},
	methods: {
		/** Whether a question or an approval waits for a person here: only a session's own worker may list them. */
		asking: method(obj({}), bool()),
		/** Puts a report into the main conversation without starting a run: the agent reads it at its next one. */
		place: method(
			obj({
				id: str(),
				name: str(),
				text: str(),
				report: obj({ thread: SessionId, title: str(), outcome: str(), text: str() }),
			}),
		),
	},
});

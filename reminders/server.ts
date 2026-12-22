// The reminders on the server: the store with its delivery routine, what a session's worker reaches of it, and the
// tools kind's switches.

import { allow, constant, defineFacet, deny, type PiRoamPrincipal } from "@earendil-works/pi-roam/v1";
import { switchesValue } from "@earendil-works/pi-roam/v1/harness";
import { serveToolSwitches } from "@earendil-works/pi-roam/v1/server/harness";
import { REMINDER_SWITCHES, ReminderToolsKind } from "./contract.ts";
import { SessionReminders } from "./own.ts";
import { remindersPlugin } from "./plugin.ts";
import { RemindersStore, serveStore } from "./store.ts";

/** The reminder tools' switches, a value per thing. */
const Switches = remindersPlugin.thingValue(ReminderToolsKind, "switches", switchesValue(REMINDER_SWITCHES));

export default defineFacet((host) => {
	serveToolSwitches(host, ReminderToolsKind, REMINDER_SWITCHES, Switches);
	serveStore(host);
	host.serve(
		SessionReminders,
		(_params, _principal, { session }, self) => {
			const store = self.get(RemindersStore, {});
			return {
				set: (args, ctx) => store.set({ session, ...args }, ctx),
				list: (_args, ctx) => store.list({ session }, ctx),
				cancel: (args, ctx) => store.cancel({ session, ...args }, ctx),
			};
		},
		{ admit: workerOnly },
	);
});

/** Admits a session's worker with its session, nobody else. */
function workerOnly(_params: object, principal: PiRoamPrincipal) {
	return constant(
		principal.kind === "worker" ? allow({ session: principal.session }) : deny("reminders: a session's agents only"),
	);
}

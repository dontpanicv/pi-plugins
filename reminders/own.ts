// What the plugin's own facets share: the server object a session's worker sets, lists and cancels reminders through.

import {
	arr,
	type Brand,
	bool,
	EpochMs,
	method,
	obj,
	Server,
	SessionId,
	type Static,
	str,
} from "@earendil-works/pi-roam/v1";
import { remindersPlugin } from "./plugin.ts";

/** A reminder's id. */
export type ReminderId = Brand<string, "vojtech.reminders.reminder">;

/** A reminder's id (see `ReminderId`). */
export const ReminderId = str<ReminderId>();

/** The longest note a reminder carries. */
export const NOTE_MAX = 4000;

/** A waiting reminder: when it is due and the agent's note to itself. */
export const Reminder = obj({ reminder: ReminderId, dueAt: EpochMs, note: str() });

/** A waiting reminder (see `Reminder`). */
export type Reminder = Static<typeof Reminder>;

/** The calling session's reminders (its worker only: an agent reaches no other session's). */
export const SessionReminders = remindersPlugin.remote("session-reminders", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({ session: SessionId }),
	state: {},
	methods: {
		/** Keeps a reminder due at `dueAt`; refused past `REMINDERS_MAX` waiting ones. */
		set: method(obj({ dueAt: EpochMs, note: str({ min: 1, max: NOTE_MAX }) }), Reminder),
		/** The waiting reminders, the next first. */
		list: method(obj({}), arr(Reminder)),
		/** Drops a waiting reminder; answers false when there is none (fired, cancelled, another session's). */
		cancel: method(obj({ reminder: ReminderId }), bool()),
	},
});

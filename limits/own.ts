// What the plugin's facets share: a subscription with its limits as the page shows them, and `Limits`, the object the
// page follows. The limits are read with the owner's sign-ins, so only an owner holds it.

import { arr, bool, EpochMs, int, num, obj, Server, type Static, str } from "@earendil-works/pi-roam/v1";
import { limitsPlugin } from "./plugin.ts";

/**
 * One limit: how much of it is left (percent), when it resets (0: it isn't running, nothing was used yet), how long it
 * runs (0: not known), and the one model it is for (`""`: all of them).
 */
export const Limit = obj({
	id: str(),
	left: num(),
	resetsAt: EpochMs,
	lengthMs: int({ min: 0 }),
	model: str(),
});

/** One limit (see `Limit`). */
export type Limit = Static<typeof Limit>;

/** A subscription, an account this Pi is signed in to: its limits as read at `readAt` (0: never), and why the last read failed (`""`: it didn't). */
export const Subscription = obj({
	id: str(),
	name: str(),
	limits: arr(Limit),
	readAt: EpochMs,
	error: str(),
});

/** A subscription (see `Subscription`). */
export type Subscription = Static<typeof Subscription>;

/** The active subscriptions, read again and again while someone holds this (`loaded`: read at least once). */
export const Limits = limitsPlugin.remote("limits", {
	version: 1,
	params: {},
	hostAddress: () => Server(),
	admission: obj({}),
	state: { loaded: bool(), subscriptions: arr(Subscription) },
});

// How a limit stands against its time: with the same share left of the limit as of its time, it lasts exactly to its
// reset.

import type { Limit } from "./own.ts";

/** A limit now, in percent: what is `left`, how much of its time is left (`time`, none while it isn't running). */
export type Pace = {
	readonly left: number;
	readonly time: number | undefined;
	/** `spare`: it will outlast its reset; `on`: about even; `over`: used too fast to last; `none`: nothing to say yet. */
	readonly standing: "spare" | "on" | "over" | "none";
	/** When it runs out at the speed so far, where that is before its reset. */
	readonly outAt: number | undefined;
};

/** Within this many points of its time a limit is on pace. */
const EVEN = 5;

/** How `limit` stands at `now`. */
export function paceOf({ left, resetsAt, lengthMs }: Limit, now: number): Pace {
	if (resetsAt === 0 || lengthMs === 0) return { left, time: undefined, standing: "none", outAt: undefined };
	// Reset since it was read: whole again until the next read says otherwise.
	if (resetsAt <= now) return { left: 100, time: undefined, standing: "none", outAt: undefined };
	const time = Math.min(100, ((resetsAt - now) / lengthMs) * 100);
	const difference = left - time;
	const standing = difference > EVEN ? "spare" : difference < -EVEN ? "over" : "on";
	const elapsed = lengthMs - (resetsAt - now);
	const outAt = standing === "over" ? now + (left * elapsed) / (100 - left) : undefined;
	return { left, time, standing, outAt };
}

/** `ms` as its two largest units: `3d 4h`, `2h 10m`, `5m`. */
export function duration(ms: number): string {
	const minutes = Math.max(1, Math.round(ms / 60_000));
	const hours = Math.floor(minutes / 60);
	const days = Math.floor(hours / 24);
	if (days > 0) return hours % 24 === 0 ? `${days}d` : `${days}d ${hours % 24}h`;
	if (hours > 0) return minutes % 60 === 0 ? `${hours}h` : `${hours}h ${minutes % 60}m`;
	return `${minutes}m`;
}

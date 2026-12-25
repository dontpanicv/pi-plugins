// Where a thread stands, from its session's row and what the project knows of it: the Overview's groups and the words
// the coordinator reads. Pure.

import type { ListedThread, Thread } from "./contract.ts";

/** The Overview's groups, in the order they show. */
export const GROUPS = ["review", "waiting", "working", "landing", "idle", "resolved"] as const;
export type Group = (typeof GROUPS)[number];

/** What a session's row says of it (`SelectionRow`'s and its summary's fields). */
export type Standing = {
	readonly attention: string;
	readonly run: "idle" | "busy" | "failed" | "stopped";
};

/** The group of a thread that stands so; `info`: what the project knows of it, once it does. */
export function groupOf(now: Standing, info: Pick<Thread, "resolvedAt" | "pr"> | undefined): Group {
	if (info !== undefined && info.resolvedAt > 0) return "resolved";
	if (now.attention === "needs-you" || now.run === "failed") return "waiting";
	if (now.run === "busy" || now.attention === "working") return "working";
	if (info?.pr?.state === "open") return info.pr.approved && info.pr.autoMerge ? "landing" : "review";
	return "idle";
}

/** The same in the coordinator's words, a failure told apart from a question. */
export function stateOf(now: Standing, info: Pick<Thread, "resolvedAt" | "pr"> | undefined): ListedThread["state"] {
	const group = groupOf(now, info);
	switch (group) {
		case "review":
			return "ready-for-review";
		case "waiting":
			return now.attention === "needs-you" ? "waiting-for-person" : "failed";
		default:
			return group;
	}
}

/** How long a thread stays idle before it counts as done (Claude's own week). */
export const IDLE_RESOLVES_MS = 7 * 24 * 60 * 60 * 1000;

/** Whether an unresolved thread is done by itself: its pull request merged, or a week idle with none open. */
export function resolvesItself(
	now: Standing & { readonly touchedAt: number },
	info: Pick<Thread, "resolvedAt" | "pr">,
	at: number,
): boolean {
	const group = groupOf(now, info);
	if (group !== "idle") return false;
	return info.pr?.state === "merged" || at - now.touchedAt > IDLE_RESOLVES_MS;
}

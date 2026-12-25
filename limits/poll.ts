// The limits read again and again while a page shows them: every five minutes at most, also across page loads (Anthropic
// refuses more), and once more when a limit resets. A failed read keeps what was known and says why.

import { setTimeout as wait } from "node:timers/promises";
import type { EpochMs } from "@earendil-works/pi-roam/v1";
import type { Subscription } from "./own.ts";

/** Reads the subscriptions: none when this Pi is signed in to none. */
export type ReadSubscriptions = (signal: AbortSignal) => Promise<Subscription[]>;

/** A refusal for asking too often: ask again after `afterMs` at the earliest (0: not said). */
export class TooSoon extends Error {
	readonly afterMs: number;

	constructor(afterMs: number) {
		super("Asked too often; asking again later.");
		this.afterMs = afterMs;
	}
}

const LOOK_MS = 30_000;
const ASK_MS = 5 * 60_000;
const TOO_SOON_MS = 15 * 60_000;

/** What the last read answered, and when to ask again: one for the server's life, so a page load asks nothing again. */
export type Memory = { subscriptions?: readonly Subscription[]; askAt: number };

/** Reads with `read` and tells `show` every answer, until the function it returns is called. */
export function pollLimits(
	read: ReadSubscriptions,
	memory: Memory,
	show: (subscriptions: Subscription[]) => void,
): () => void {
	const stop = new AbortController();
	const { signal } = stop;
	if (memory.subscriptions !== undefined) show([...memory.subscriptions]);
	void poll(read, memory, show, signal).catch((error: unknown) => {
		// Only the stop ends the loop: a failed read is shown.
		if (!signal.aborted) throw error;
	});
	return () => stop.abort();
}

async function poll(
	read: ReadSubscriptions,
	memory: Memory,
	show: (subscriptions: Subscription[]) => void,
	signal: AbortSignal,
): Promise<void> {
	while (!signal.aborted) {
		if (Date.now() >= memory.askAt) {
			const next = await ask(read, memory.subscriptions ?? [], signal);
			if (signal.aborted) return;
			Object.assign(memory, next);
			show([...next.subscriptions]);
		}
		await wait(LOOK_MS, undefined, { signal });
	}
}

/** Nothing read yet: shown with why the first read failed. */
const UNREAD: Subscription = { id: "claude", name: "Claude", limits: [], readAt: 0 as EpochMs, error: "" };

async function ask(
	read: ReadSubscriptions,
	before: readonly Subscription[],
	signal: AbortSignal,
): Promise<Required<Memory>> {
	try {
		const subscriptions = await read(signal);
		return { subscriptions, askAt: nextAsk(subscriptions, Date.now()) };
	} catch (error) {
		const text = error instanceof Error ? error.message : String(error);
		return {
			subscriptions: (before.length > 0 ? before : [UNREAD]).map((each) => ({ ...each, error: text })),
			askAt: Date.now() + (error instanceof TooSoon ? Math.max(error.afterMs, TOO_SOON_MS) : ASK_MS),
		};
	}
}

/** Five minutes from `now`, or just after the first limit that resets sooner. */
export function nextAsk(subscriptions: readonly Subscription[], now: number): number {
	const resets = subscriptions.flatMap(({ limits }) => limits.map(({ resetsAt }) => resetsAt + 5_000));
	return Math.min(now + ASK_MS, ...resets.filter((at) => at > now + LOOK_MS));
}

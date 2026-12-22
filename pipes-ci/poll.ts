// The CI read again and again: every 15 seconds while a run is active, else every 30. A failed read keeps the runs known
// and says why.

import { setTimeout as wait } from "node:timers/promises";
import type { ReadRuns } from "./github.ts";
import { type CiState, isActive } from "./own.ts";

const ACTIVE_MS = 15_000;
const QUIET_MS = 30_000;

/** Nothing read yet. */
export const NOT_LOADED: CiState = { loaded: false, runs: [], error: "" };

/** Reads with `read` and tells `show` each answer until the function it returns is called. */
export function pollRuns(read: ReadRuns, show: (state: CiState) => void): () => void {
	const stop = new AbortController();
	void poll(read, show, stop.signal).catch((error: unknown) => {
		// Only the stop ends the loop: a failed read is shown.
		if (!stop.signal.aborted) throw error;
	});
	return () => stop.abort();
}

async function poll(read: ReadRuns, show: (state: CiState) => void, signal: AbortSignal): Promise<void> {
	let state = NOT_LOADED;
	while (!signal.aborted) {
		try {
			state = { loaded: true, runs: await read(signal), error: "" };
		} catch (error) {
			state = { ...state, loaded: true, error: error instanceof Error ? error.message : String(error) };
		}
		if (signal.aborted) return;
		show(state);
		await wait(state.runs.some(isActive) ? ACTIVE_MS : QUIET_MS, undefined, { signal });
	}
}

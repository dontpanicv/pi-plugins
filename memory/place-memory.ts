// Has the memory of the session's place made (`SessionMemory.ensure`) once the session's worker runs, and again when the
// session is moved to another place; the first request waits for it, so also a place's first session starts with one.

import { awaitWithContext, type Context, reportError } from "@earendil-works/pi-roam/v1";
import { chord } from "@earendil-works/pi-roam/v1/worker";
import type { SessionObjects } from "@earendil-works/pi-roam/v1/worker/harness";
import { type MemoryId, MemoryKind } from "./contract.ts";
import { SessionMemory } from "./own.ts";

/** What `ensure` answered; `undefined`: it failed, and was reported. */
type Ensured = { readonly memory: MemoryId; readonly given: boolean } | undefined;

/** The session's place's memory being there (see the file's head). */
export class PlaceMemory {
	readonly #first = Promise.withResolvers<Ensured>();
	#now: Promise<Ensured> = this.#first.promise;

	/** Follows the place `objects`' session sits in until `context` ends. */
	async follow({ here }: SessionObjects, context: Context): Promise<void> {
		let place: string | null | undefined;
		const at = (parent: string | null) => {
			if (parent === place) return;
			place = parent;
			this.#now = ensure(context);
			this.#first.resolve(this.#now);
		};
		at(here.info.value.parent);
		const watch = await here.info.watch(context);
		at(watch.value.parent);
		watch.start(async (call) => {
			if (call.kind === "value") at(call.value.parent);
		});
	}

	/** Resolves once the session's part holds its place's memory, or never will. */
	async ready({ given }: SessionObjects, context: Context): Promise<void> {
		const ensured = await awaitWithContext(this.#now, context);
		if (ensured?.given === true) await given(MemoryKind, ensured.memory, context);
	}
}

/** Has the memory made; a failure is reported, and the session goes on without one. */
async function ensure(context: Context): Promise<Ensured> {
	try {
		return await chord(async (ctx) => (await ctx.get(SessionMemory, {})).ensure({}, ctx), context);
	} catch (error) {
		if (context.abortSignal?.aborted !== true)
			reportError("memory: the place's memory couldn't be made", error, context);
		return undefined;
	}
}

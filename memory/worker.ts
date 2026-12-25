// The memory on a session's worker: the `memory` tool and the two prompt sections, of the memory living right above the
// session. One from further up (Pi's, for a session in a project) is another place's and gives nothing here. Switched
// off, nothing of it is left: no tool, no section.

import { defineFacet, reportError, withTicks } from "@earendil-works/pi-roam/v1";
import { againWhen, type HarnessPart, thingHarness, thingTools } from "@earendil-works/pi-roam/v1/worker/harness";
import { type MemoryId, MemoryKind } from "./contract.ts";
import { PlaceMemory } from "./place-memory.ts";
import { type Held, memorySections } from "./sections.ts";
import { memoryTool, placeTool } from "./tool.ts";

export default defineFacet((_host, self) => {
	thingTools(self, MemoryKind, {
		description: "Memories of other places you are Admin in (your own place's is the `memory` tool's).",
		tools: () => [placeTool()],
	});
	const place = new PlaceMemory();
	/** What the memory last held gives, made once for it: a part called again installs nothing new. */
	let made:
		| ({ readonly memory: MemoryId; readonly ref: Held["ref"] } & Pick<HarnessPart, "tools" | "prompt">)
		| undefined;
	const of = (held: Held) => {
		if (made?.memory !== held.thing || made.ref !== held.ref)
			made = { memory: held.thing, ref: held.ref, tools: [memoryTool(held.thing)], prompt: memorySections(held) };
		return { tools: made.tools, prompt: made.prompt };
	};
	thingHarness(self, MemoryKind, (things, objects) => {
		const always: HarnessPart = {
			// Started, never waited for: `ready` waits, with a bound of the harness's.
			effect: async (_h, context) => {
				place.follow(objects, context).catch((error: unknown) => {
					if (context.abortSignal?.aborted !== true) reportError("memory: following the place", error, context);
				});
			},
			ready: (context) => place.ready(objects, context),
		};
		const held = things.find(({ depth }) => depth === 1);
		const read = withTicks(held?.ref, "read");
		if (held === undefined || read === undefined) return always;
		const again = againWhen([read.enabled], (on) => on);
		return { ...always, again, ...(read.enabled.value ? of(held) : {}) };
	});
});

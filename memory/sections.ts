// The memory's two prompt sections: how to use it (`memory`, always the same text) and the index (`memory_index`).
//
// The index is read when a run starts and stays as it is until the run ends, though other sessions write meanwhile: a
// changed section is sent again whole, and a project's threads writing at once would otherwise send each other the index
// after every note. The next turn has it as it is then; the agent's own changes it knows from its calls.

import { withTicks } from "@earendil-works/pi-roam/v1";
import { type ConversationId, type EntryId, LiveDoc, type PromptSection } from "@earendil-works/pi-roam/v1/worker";
import type { HeldThing } from "@earendil-works/pi-roam/v1/worker/harness";
import type { MemoryKind } from "./contract.ts";
import { GUIDE } from "./guide.ts";
import { INDEX_BYTES, INDEX_LINES } from "./index-file.ts";
import { MEMORY_TOOL } from "./own.ts";

/** A memory the agents hold. */
export type Held = HeldThing<typeof MemoryKind>;

/** The sections of `held`. */
export function memorySections(held: Held): readonly PromptSection[] {
	/** Each conversation's run and the index it started with. */
	const started = new Map<ConversationId, { readonly run: EntryId; readonly text: string }>();
	return [
		// A subagent kept to other tools reads the index alone.
		{
			key: "memory",
			render: ({ agent }) => (agent.tools.some(({ name }) => name === MEMORY_TOOL) ? GUIDE : undefined),
		},
		{
			key: "memory_index",
			render: async ({ conversationId, read }, context) => {
				const run = (await read.snapshot(LiveDoc, conversationId, context))?.run?.first;
				const kept = started.get(conversationId);
				if (kept !== undefined && kept.run === run) return kept.text;
				const index = withTicks(held.ref, "read")?.index.value;
				if (index === undefined) return undefined;
				const text = indexText(index);
				if (run === undefined) started.delete(conversationId);
				else started.set(conversationId, { run, text });
				return text;
			},
		},
	];
}

/** The index as the agents read it; nothing in it closes the section it is in. */
export function indexText({ text, cut }: { readonly text: string; readonly cut: boolean }): string {
	if (text === "") return "MEMORY.md is empty: nothing is remembered yet.";
	const kept = text.replace(/<(?=\s*\/?\s*memory_index)/gi, "&lt;");
	if (!cut) return kept;
	return `${kept}\n\n(MEMORY.md goes on past its read limit of ${INDEX_LINES} lines or ${INDEX_BYTES / 1000}KB: the rest is not loaded. Shorten it.)`;
}

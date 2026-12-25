// A Space in the prompts of its session and its threads, their tools and what they may not call.

import { type Context, defineFacet, sessionOf, withTicks } from "@earendil-works/pi-roam/v1";
import { chord, GenerationTask, hook, ToolTask } from "@earendil-works/pi-roam/v1/worker";
import { againWhen, type SessionObjects, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { askTool } from "./ask-tool.ts";
import { SpaceKind, ThreadKind } from "./contract.ts";
import { refusedInSpace, refusedReadOnly } from "./guard.ts";
import { lookTools } from "./look-tools.ts";
import { spaceSection, threadSection } from "./prompt.ts";
import { answeredAt, closeAnswered, serveSessionWorker } from "./session-worker.ts";
import { spaceTools } from "./tools.ts";

export default defineFacet((host, self) => {
	serveSessionWorker(host);
	thingHarness(self, SpaceKind, (things, { here }) => {
		const held = things.at(-1);
		const space = held === undefined ? undefined : withTicks(held.ref, "coordinate");
		if (held === undefined || space === undefined) return {};
		return {
			tools: [...spaceTools(held.thing), ...lookTools(), askTool()],
			hooks: [guard((name) => refusedInSpace(name)), closesQuestions(here)],
			prompt: [
				{
					key: "space",
					render: () =>
						spaceSection({
							goal: space.goal.value,
							instructions: space.instructions.value,
							paused: space.paused.value,
							filesFolder: space.filesFolder.value,
							schedules: space.schedules.value,
						}),
				},
			],
		};
	});
	thingHarness(self, ThreadKind, (things, { here }) => {
		const held = things.at(-1);
		const thread = held === undefined ? undefined : withTicks(held.ref, "read");
		if (thread === undefined) return {};
		// Read at each call; not known: it may only look.
		const readOnly = () => thread.readOnly.value !== false;
		return {
			tools: [...(readOnly() ? lookTools() : []), askTool()],
			hooks: [guard((name, args) => (readOnly() ? refusedReadOnly(name, args) : undefined)), closesQuestions(here)],
			again: againWhen([thread.readOnly], (now) => now),
			prompt: [
				{
					key: "space_thread",
					render: () =>
						// Its Space gone, it is a session like any other, but that it still may only look.
						thread.space.value === null
							? undefined
							: threadSection({
									goal: thread.goal.value,
									instructions: thread.instructions.value,
									filesFolder: thread.filesFolder.value,
									branch: thread.branch.value,
									readOnly: readOnly(),
								}),
				},
			],
		};
	});
});

/** Refuses a call before it runs, whoever makes it: the model, a script, a subagent. */
function guard(refused: (name: string, args: Readonly<Record<string, unknown>>) => string | undefined) {
	return hook(ToolTask, {
		beforeTool: (call) => {
			const why = refused(call.name, call.arguments);
			return why === undefined ? undefined : { block: why };
		},
	});
}

/** Closes the questions a person answered by writing in the chat, once the run that read it ended. */
function closesQuestions(here: SessionObjects["here"]) {
	return hook(GenerationTask, {
		afterRun: async (_run, api, context: Context) => {
			const { items } = await api.entries({ order: "descending" }, 100, undefined, context);
			const session = sessionOf(here.info.value.workspace);
			await chord((ctx) => closeAnswered(session, answeredAt(items), ctx), context);
			return undefined;
		},
	});
}

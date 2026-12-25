// A Space in the prompts of its session and its threads, its tools in its own session, and what the server asks a
// thread's worker: whether something in it waits for a person.

import { allow, constant, defineFacet, deny, SessionRequests, withTicks } from "@earendil-works/pi-roam/v1";
import { thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { SpaceKind, ThreadKind } from "./contract.ts";
import { Asking } from "./own.ts";
import { spaceSection, threadSection } from "./prompt.ts";
import { spaceTools } from "./tools.ts";

export default defineFacet((host, self) => {
	host.serve(
		Asking,
		({ session }) => ({
			now: async (_args, ctx) => {
				const requests = await ctx.get(SessionRequests, { session });
				return (await requests.page({ closed: false, limit: 1 }, ctx)).rows.length > 0;
			},
		}),
		{
			admit: (_params, principal) =>
				constant(principal.kind === "server" ? allow({}) : deny("spaces: the server only")),
		},
	);
	thingHarness(self, SpaceKind, (things) => {
		const held = things.at(-1);
		const space = held === undefined ? undefined : withTicks(held.ref, "coordinate");
		if (held === undefined || space === undefined) return {};
		return {
			tools: spaceTools(held.thing),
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
	thingHarness(self, ThreadKind, (things) => {
		const held = things.at(-1);
		const thread = held === undefined ? undefined : withTicks(held.ref, "read");
		if (thread === undefined) return {};
		return {
			prompt: [
				{
					key: "space_thread",
					render: () =>
						// Its Space gone, it is a session like any other.
						thread.space.value === null
							? undefined
							: threadSection({
									goal: thread.goal.value,
									instructions: thread.instructions.value,
									filesFolder: thread.filesFolder.value,
									branch: thread.branch.value,
								}),
				},
			],
		};
	});
});

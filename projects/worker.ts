// The project in the prompts of its sessions, and the coordinator's tools in its conversation. Every session of a
// project holds the coordinator thing: whose conversation it is decides what the session gets.

import { defineFacet, sessionOf, withTicks } from "@earendil-works/pi-roam/v1";
import { againAll, againWhen, thingHarness } from "@earendil-works/pi-roam/v1/worker/harness";
import { CoordinatorKind } from "./contract.ts";
import { coordinatorSection, threadSection } from "./prompt.ts";
import { coordinatorTools } from "./tools.ts";

export default defineFacet((_host, self) => {
	thingHarness(self, CoordinatorKind, (things, { here }) => {
		const nearest = things.at(-1);
		const project = nearest === undefined ? undefined : withTicks(nearest.ref, "coordinate");
		if (nearest === undefined || project === undefined) return {};
		const own = sessionOf(here.info.value.workspace);
		const conversation = project.conversation.value;
		return {
			tools: conversation === own ? coordinatorTools(nearest.thing) : [],
			prompt: [
				{
					key: "project",
					render: () => {
						const context = {
							goal: project.goal.value,
							instructions: project.instructions.value,
							paused: project.paused.value,
							filesFolder: project.filesFolder.value,
						};
						if (project.conversation.value === own)
							return coordinatorSection({ ...context, schedules: project.schedules.value });
						return threadSection(
							context,
							project.threads.value.find((one) => one.thread === own),
						);
					},
				},
			],
			again: againAll(againWhen([project.conversation], (session) => session)),
		};
	});
});

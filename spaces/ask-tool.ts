// The tool a Space and its threads ask the person with.

import { arr, described, obj } from "@earendil-works/pi-roam/v1";
import { raiseAsAgents } from "@earendil-works/pi-roam/v1/worker";
import { defineTool } from "@earendil-works/pi-roam/v1/worker/harness";
import { Question, QuestionsAsked } from "./questions.ts";

export function askTool() {
	return defineTool({
		name: "ask_person",
		direct: true,
		scope: "main",
		description:
			"Asks the person questions with options to press, in the conversation: a decision that is theirs, never what you " +
			"can find out or what has an obvious answer. They may also write their own answer. Returns at once: say in a " +
			"line what depends on it, then end your turn. The answer comes as their next message; one they left out is open.",
		parameters: obj({
			questions: described(
				arr(Question, { min: 1, max: 6 }),
				"Each stands alone, with 2 to 8 options that exclude each other, or `several: true`. Mark the one you would " +
					"take `recommended`, and say in a `description` what an option means where its label doesn't.",
			),
		}),
		execute: async (input, _api, context) => {
			const { status } = await raiseAsAgents(QuestionsAsked, { input, why: "" }, context);
			const text =
				status === "open" ? "Asked. End your turn: the answer comes as the person's next message." : status;
			return { output: [{ type: "text", text }] };
		},
	});
}

// Questions an agent asks the person with options to press: the request, and the words an answer reaches the agent in.

import { arr, bool, int, obj, opt, participant, type Static, str } from "@earendil-works/pi-roam/v1";
import { messages } from "./messages.ts";
import { spacesPlugin } from "./plugin.ts";

/** One question: its options, and whether several may be picked. A person may always write an answer of their own. */
export const Question = obj({
	question: str({ min: 1, max: 1000 }),
	options: arr(
		obj({
			label: str({ min: 1, max: 200 }),
			description: opt(str({ max: 500 })),
			recommended: opt(bool()),
		}),
		{ min: 2, max: 8 },
	),
	several: opt(bool()),
});
export type Question = Static<typeof Question>;

/** What was picked of each question, in their order, and what was written beside or instead. */
export const Picks = arr(obj({ picked: arr(int({ min: 0 })), own: str({ max: 4000 }) }), { max: 6 });
export type Picks = Static<typeof Picks>;

/**
 * Questions waiting for the person. The answer goes to the agent as the person's own message, so the request gives no
 * notice of its own; one answered by writing in the chat instead is withdrawn (`closeAnswered`, `worker.ts`).
 */
export const QuestionsAsked = spacesPlugin.request("questions", {
	version: 1,
	input: obj({ questions: arr(Question, { min: 1, max: 6 }) }),
	answer: obj({ picks: Picks }),
	raisedBy: "agents",
	workerRaise: true,
	notice: false,
	answeredBy: { atLeast: participant },
	// As long as Pi lets a request wait: 90 days.
	lasts: 90 * 86_400_000,
	title: messages.message("questionsTitle"),
	describe: ({ questions }) => questions.map(({ question }) => question).join("\n"),
	waiting: "Waiting for an answer",
});

/** Whether a question has an answer. */
export function answered(pick: Picks[number] | undefined): boolean {
	return pick !== undefined && (pick.picked.length > 0 || pick.own.trim() !== "");
}

/** The answers as the person's message, plain as Pi draws those; a question left open is named as such, so nothing is taken for a yes. */
export function answerText(questions: readonly Question[], picks: Picks): string {
	return questions
		.map(({ question, options }, at) => {
			const pick = picks[at];
			const chosen = (pick?.picked ?? []).flatMap((one) => options[one]?.label ?? []);
			const own = pick?.own.trim() ?? "";
			const lines = [...chosen, ...(own === "" ? [] : [own])].map((line) => `- ${line}`);
			return `${question}\n${lines.length === 0 ? "- (not answered)" : lines.join("\n")}`;
		})
		.join("\n\n");
}

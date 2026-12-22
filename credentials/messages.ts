// The plugin's texts people read: its tools' Settings, the request's form, its calls' lines in the transcript.

import { credentialsPlugin } from "./plugin.ts";

export const messages = credentialsPlugin.messages({
	en: {
		kindTitle: "Credentials",
		toolsNote:
			"Agents can ask you for a password or token in a private form and use it in commands without seeing it.",
		toolsHidden: "Disabled here: agents here and below can't ask for credentials.",
		toolAsk: "Ask a person for a credential",
		toolRun: "Run commands with a credential",
		toolList: "List kept credentials",
		toolForget: "Delete a credential",
		requestTitle: "Enter a credential",
		kept: (minutes: number) =>
			`Stored encrypted for this session and deleted after ${duration(minutes)}. The agent's commands can use it; it is not shown to the agent.`,
		show: "Show",
		hide: "Hide",
		save: "Save",
		decline: "Decline",
		declineFailed: "Couldn't decline. Try again.",
		cardRan: "Ran a command with a credential",
		cardRanTimes: (count: number, place: "first" | "later") =>
			`${place === "first" ? "Ran" : "ran"} ${count === 1 ? "a command" : `${count} commands`} with a credential`,
	},
});

/** `minutes` in words: "1 hour", "90 minutes". */
function duration(minutes: number): string {
	const [count, unit] = minutes % 60 === 0 ? [minutes / 60, "hour"] : [minutes, "minute"];
	return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

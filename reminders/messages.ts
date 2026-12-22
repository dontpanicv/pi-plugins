// The plugin's texts people read: its tools' Settings and its calls' lines in the transcript.

import { remindersPlugin } from "./plugin.ts";

export const messages = remindersPlugin.messages({
	en: {
		kindTitle: "Reminders",
		toolsNote: "Agents can wake themselves up later, in some minutes or at a time of day.",
		toolsHidden: "Disabled here: agents here and below can't set reminders.",
		toolSet: "Set a reminder",
		toolList: "List waiting reminders",
		toolCancel: "Cancel a reminder",
		cardSet: "Set a reminder",
		cardSetTimes: (count: number, place: "first" | "later") =>
			`${place === "first" ? "Set" : "set"} ${count === 1 ? "a reminder" : `${count} reminders`}`,
	},
});

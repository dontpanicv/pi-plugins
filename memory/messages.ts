// The plugin's texts people read: the memory's view and Settings, and the tool's lines in the transcript.

import { memoryPlugin } from "./plugin.ts";

export const messages = memoryPlugin.messages({
	en: {
		kindTitle: "Memory",
		view: "Memory",
		tickRead: "Read",
		tickWrite: "Write",
		tickEdit: "Switch",
		hiddenLine: "Disabled here: sessions here have no memory.",
		enabled: "Agents use this memory",
		enabledNote:
			"Sessions here start from MEMORY.md and open the other files when they need them. Off, the files stay.",
		files: "Files",
		file: "File",
		index: "Every session here starts with this file.",
		updated: (when: string) => `Updated ${when}`,
		emptyIndex: "Nothing remembered yet. Ask an agent here to remember something.",
		save: "Save",
		discard: "Discard",
		delete: "Delete",
		deleteTitle: (name: string) => `Delete ${name}?`,
		deleteText: "Agents here no longer know what is in it. This can't be undone.",
		changed:
			"This file changed while you were editing. Discard to see it as it is now; copy your text first to keep it.",
		gone: "This file is gone.",
		back: "All files",
		noDeleteIndex: "MEMORY.md can't be deleted: empty it instead.",
		tooLarge: "That is too much text for one memory file.",
		secret: "That looks like it holds a secret. Agents and people here would all read it, so it isn't saved.",
		cardRecalled: (name: string) => `Recalled ${name}`,
		cardSaved: (name: string) => `Saved ${name}`,
		cardForgot: (name: string) => `Forgot ${name}`,
		cardUsed: "Used memory",
		cardTimes: (count: number, place: "first" | "later") =>
			`${place === "first" ? "Used" : "used"} memory${count === 1 ? "" : ` ${count} times`}`,
	},
});

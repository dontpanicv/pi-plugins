// The plugin's texts people read.

import { pipesCiPlugin } from "./plugin.ts";

export const messages = pipesCiPlugin.messages({
	en: {
		title: "Pipes CI",
		ci: "CI",
		now: "Running now",
		history: "History",
		empty: "No runs",
		jobsDone: (done: number, all: number) => `${done} of ${all} jobs`,
		running: "Running",
		queued: "Queued",
		waiting: "Waiting for approval",
		passed: "Passed",
		failed: "Failed",
		cancelled: "Cancelled",
		skipped: "Skipped",
	},
});

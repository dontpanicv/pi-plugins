// The plugin's texts people read.

import { limitsPlugin } from "./plugin.ts";

export const messages = limitsPlugin.messages({
	en: {
		summary: (names: string) => `Limits: ${names}`,
		nameLeft: (name: string, left: number) => `${name} ${left}% left`,
		hours: (hours: number) => `${hours} hours`,
		week: "Week",
		days: (days: number) => `${days} days`,
		limit: "Limit",
		weekOf: (model: string) => `Week, ${model}`,
		left: (left: number) => `${left}% left`,
		resets: (time: string) => `Resets in ${time}`,
		unused: "Not started",
		spare: (points: number) => `${points}% to spare`,
		on: "On pace",
		over: (points: number) => `${points}% over pace`,
		out: (time: string) => `Runs out in ${time}`,
	},
});

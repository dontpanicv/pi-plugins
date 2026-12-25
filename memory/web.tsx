// The memory on the page: the kind's view and Settings, the memory tool's lines in the transcript, the texts.

import { defineFacet, type JsonValue, Translations } from "@earendil-works/pi-roam/v1";
import { MemoryIcon, thingPage } from "@earendil-works/pi-roam/v1/web";
import { toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { MemoryKind, MemoryView } from "./contract.ts";
import { MemoryRoute } from "./memory-route.ts";
import { MEMORY_READ, MemoryScreen, MemorySettings, SETTINGS_READ } from "./memory-view.tsx";
import { messages } from "./messages.ts";
import { MEMORY_TOOL } from "./own.ts";
import { ROOT } from "./paths.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	thingPage(self, MemoryKind, {
		title: messages.message("kindTitle"),
		icon: MemoryIcon,
		hiddenLine: messages.message("hiddenLine"),
		views: [
			{
				id: MemoryView,
				title: messages.message("view"),
				area: "main",
				component: MemoryScreen,
				route: MemoryRoute,
				read: MEMORY_READ,
			},
		],
		settings: { component: MemorySettings, read: SETTINGS_READ },
	});
	toolCard(self, MEMORY_TOOL, {
		describe: ({ args }) => described(args.kind === "object" ? args.value : {}),
		summary: (count, place) => ({ message: messages.message("cardTimes", count, place), count }),
	});
});

/** A call's line: what it did with which file, as its arguments (the model's) say. */
function described(args: { readonly [name: string]: JsonValue }) {
	const { command, path, new_path: moved } = args;
	const at = command === "rename" ? moved : path;
	if (typeof at !== "string") return { kind: "read" as const, verb: messages.message("cardUsed") };
	const name = at.startsWith(`${ROOT}/`) ? at.slice(ROOT.length + 1) : at;
	switch (command) {
		case "view":
			return { kind: "read" as const, verb: messages.message("cardRecalled", name), object: name };
		case "delete":
			return { kind: "edit" as const, verb: messages.message("cardForgot", name), object: name };
		default:
			return { kind: "edit" as const, verb: messages.message("cardSaved", name), object: name };
	}
}

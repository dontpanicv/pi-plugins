// The reminders on the page: the tools kind's switches in Settings, a set call's line in the transcript, the texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, HistoryIcon } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { REMINDER_SWITCHES, ReminderToolsKind, SET_TOOL } from "./contract.ts";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	switchesPage(self, ReminderToolsKind, {
		makeRow: CheckRow,
		title: messages.message("kindTitle"),
		icon: HistoryIcon,
		switches: REMINDER_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: {
			set: { label: messages.message("toolSet") },
			list: { label: messages.message("toolList") },
			cancel: { label: messages.message("toolCancel") },
		},
	});
	toolCard(self, SET_TOOL, {
		describe: () => ({ kind: "edit", verb: messages.message("cardSet") }),
		summary: (count, place) => ({ message: messages.message("cardSetTimes", count, place), count }),
	});
});

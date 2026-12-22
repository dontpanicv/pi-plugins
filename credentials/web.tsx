// The credentials on the page: the request's form, the tools kind's switches in Settings, a run's line in the
// transcript, the texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { CheckRow, KeyIcon, requestForm } from "@earendil-works/pi-roam/v1/web";
import { switchesPage } from "@earendil-works/pi-roam/v1/web/harness";
import { toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { CREDENTIAL_SWITCHES, CredentialRequest, CredentialToolsKind, RUN_TOOL } from "./contract.ts";
import { CredentialRequestForm } from "./credential-form.tsx";
import { messages } from "./messages.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	requestForm(self, CredentialRequest, CredentialRequestForm, {
		title: messages.message("requestTitle"),
		icon: KeyIcon,
		// What is typed stays while the request is read again.
		keepDraft: true,
	});
	switchesPage(self, CredentialToolsKind, {
		makeRow: CheckRow,
		title: messages.message("kindTitle"),
		icon: KeyIcon,
		switches: CREDENTIAL_SWITCHES,
		note: messages.message("toolsNote"),
		hiddenLine: messages.message("toolsHidden"),
		labels: {
			ask: { label: messages.message("toolAsk") },
			run: { label: messages.message("toolRun") },
			list: { label: messages.message("toolList") },
			forget: { label: messages.message("toolForget") },
		},
	});
	toolCard(self, RUN_TOOL, {
		describe: () => ({ kind: "command", verb: messages.message("cardRan") }),
		summary: (count, place) => ({ message: messages.message("cardRanTimes", count, place), count }),
	});
});

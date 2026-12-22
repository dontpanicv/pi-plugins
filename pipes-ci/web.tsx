// The CI on the page: the pane of a session's area, the composer's CI button that opens it in the Pipes project, and
// the texts.

import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { PublishedWithChangesIcon } from "@earendil-works/pi-roam/v1/web";
import { composerPart, SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { CiButton } from "./ci-button.tsx";
import { CiPane } from "./ci-pane.tsx";
import { messages } from "./messages.ts";
import { CiPaneToken } from "./own.web.ts";
import { pipesCiPlugin } from "./plugin.ts";

export default defineFacet((_host, self) => {
	self.contribute(SessionParts, [
		sidePart({
			token: CiPaneToken,
			title: messages.message("title"),
			icon: PublishedWithChangesIcon,
			component: CiPane,
		}),
	]);
	composerPart(self, { slot: "footer", part: pipesCiPlugin.id("button"), component: CiButton });
	self.contribute(Translations, messages.translations);
});

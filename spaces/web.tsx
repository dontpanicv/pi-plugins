// The plugin on the page: the switch on every start screen and the screen that makes a Space, the Overview beside a
// Space's conversation and the button to it, a Space's rows in the transcript, and its things' Settings.

import "./rail-graph.css";
import { defineFacet, Pi, Translations } from "@earendil-works/pi-roam/v1";
import { Project } from "@earendil-works/pi-roam/v1/coding";
import {
	CallSplitIcon,
	ForumIcon,
	pageHold,
	requestForm,
	thingPage,
	workspaceView,
} from "@earendil-works/pi-roam/v1/web";
import {
	composerPart,
	entryRenderer,
	SessionParts,
	sidePart,
	toolCard,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { MessageApproval, NewSpaceView, Report, SpaceKind, START_TOOL, ThreadKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { NEW_SPACE_READ, NewSpace } from "./new-space.tsx";
import { Overview, overviewRoute } from "./overview.tsx";
import { OverviewPane } from "./own.web.ts";
import { spacesPlugin } from "./plugin.ts";
import { QuestionsAsked } from "./questions.ts";
import { QuestionsForm } from "./questions-form.tsx";
import { RailGraph } from "./rail-graph.tsx";
import { SpaceButton } from "./space-button.tsx";
import { SpaceKindSettings } from "./space-settings.tsx";
import { StartSwap, StartSwitch } from "./start-switch.tsx";
import { MessageForm, ReportRow, startCard } from "./transcript.tsx";
import { SPACE_READ } from "./use-space.ts";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	composerPart(self, { slot: "below", part: spacesPlugin.id("switch"), component: StartSwitch });
	pageHold(self, StartSwap);
	pageHold(self, RailGraph);
	workspaceView(self, {
		id: NewSpaceView,
		title: messages.message("newSpace"),
		component: NewSpace,
		read: NEW_SPACE_READ,
		kinds: [Pi, Project],
	});
	composerPart(self, { slot: "footer", part: spacesPlugin.id("button"), component: SpaceButton });
	self.contribute(SessionParts, [
		sidePart({
			token: OverviewPane,
			title: messages.message("overview"),
			icon: CallSplitIcon,
			component: Overview,
			route: overviewRoute,
			// Only a Space has one: its button and its rows open it.
			opens: "open",
		}),
	]);
	thingPage(self, SpaceKind, {
		title: messages.message("space"),
		icon: CallSplitIcon,
		configuration: true,
		views: [],
		settings: { component: SpaceKindSettings, read: SPACE_READ },
	});
	thingPage(self, ThreadKind, {
		title: messages.message("thread"),
		icon: CallSplitIcon,
		configuration: true,
		views: [],
	});
	entryRenderer(self, Report, ReportRow);
	toolCard(self, START_TOOL, startCard);
	requestForm(self, QuestionsAsked, QuestionsForm, {
		title: messages.message("questionsTitle"),
		icon: ForumIcon,
		// The form says each question over its options: not said twice.
		description: () => null,
		// What is picked stays while the request is read again.
		keepDraft: true,
	});
	toolCard(self, "ask_person", {
		describe: () => ({ kind: "agent", verb: messages.message("cardAsked") }),
		summary: (count, place) => ({ message: messages.message("cardAskedTimes", count, place), count }),
	});
	requestForm(self, MessageApproval, MessageForm, {
		title: messages.message("approvalTitle"),
		icon: CallSplitIcon,
	});
});

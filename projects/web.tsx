// The plugin on the page: the project workspace kind with its page and make form, the coordinator thing's Settings, the
// conversation's rows, and what is offered first in a project.

import { defineFacet, Pi, Translations } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { DocumentKind } from "@earendil-works/pi-roam/v1/markdown-documents";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { CallSplitIcon, Recommended, requestForm, thingPage, workspacePage } from "@earendil-works/pi-roam/v1/web";
import { entryRenderer, toolCard } from "@earendil-works/pi-roam/v1/web/transcript";
import { CoordinatedProject, CoordinatorKind, MessageApproval, ProjectPage, Report, START_TOOL } from "./contract.ts";
import { messages } from "./messages.ts";
import { ProjectMake } from "./project-make.tsx";
import { ProjectPageView } from "./project-page.tsx";
import { CoordinatorSettings, PROJECT_READ } from "./project-settings.tsx";
import { projectRoute } from "./route.ts";
import { MessageForm, ReportRow, startCard } from "./transcript.tsx";

export default defineFacet((_host, self) => {
	self.contribute(Translations, messages.translations);
	workspacePage(self, CoordinatedProject, {
		title: messages.message("project"),
		icon: CallSplitIcon,
		make: { component: ProjectMake },
		views: [{ id: ProjectPage, title: messages.message("page"), component: ProjectPageView, route: projectRoute }],
	});
	thingPage(self, CoordinatorKind, {
		title: messages.message("coordinator"),
		icon: CallSplitIcon,
		configuration: true,
		views: [],
		settings: { component: CoordinatorSettings, read: PROJECT_READ },
	});
	self.contribute(Recommended, [
		{ place: Pi, app: CodingApp, kinds: [CoordinatedProject] },
		{ place: CoordinatedProject, kinds: [SessionWorkspace, DocumentKind] },
	]);
	entryRenderer(self, Report, ReportRow);
	toolCard(self, START_TOOL, startCard);
	requestForm(self, MessageApproval, MessageForm, {
		title: messages.message("approvalTitle"),
		icon: CallSplitIcon,
	});
});

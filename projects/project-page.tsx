// A project's page: its conversation, and beside it the Overview (its threads by what they need, its context, its
// schedules, its settings). A thread opens in the Overview's place, whole: its transcript, approvals and composer. On a
// phone one of the two shows at a time.

import { Button, IconButton, Tabs, Text } from "@earendil-works/elanor-react";
import type { SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ArrowBackIcon,
	DockToRightIcon,
	ErrorLine,
	NotAvailable,
	OpenInNewIcon,
	useAction,
	useLinks,
	useMessages,
	useNarrowViewport,
	useThing,
	useThings,
	type ViewRoute,
	type WorkspaceViewProps,
} from "@earendil-works/pi-roam/v1/web";
import { SessionFrame } from "@earendil-works/pi-roam/v1/web/coding";
import { useCallback, useState } from "react";
import { ContextTab } from "./context-tab.tsx";
import { type CoordinatorId, CoordinatorKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { OpenThreadHere } from "./open-thread.ts";
import styles from "./project.module.css";
import { PROJECT_READ, type ProjectHeld, ProjectSettings } from "./project-settings.tsx";
import { ScheduledTab } from "./scheduled-tab.tsx";
import { ThreadsTab, useWaiting } from "./threads-tab.tsx";

type Route = ViewRoute<SessionId | undefined>;

/** The page of project `workspace`. */
export function ProjectPageView({ workspace, route }: WorkspaceViewProps<readonly [], SessionId | undefined>) {
	const things = useThings(workspace, { kind: CoordinatorKind });
	// Its own one, never one coming down from a project above.
	const row = things.kind === "ready" ? things.rows.find((one) => one.from === null) : undefined;
	const hold = useThing(CoordinatorKind, workspace, row?.thing as CoordinatorId | undefined, PROJECT_READ);
	if (things.kind === "failed") return <ErrorLine text={things.error} />;
	if (things.kind === "ready" && row === undefined) return <NotAvailable />;
	switch (hold.kind) {
		case "loading":
			return null;
		case "unavailable":
			return <NotAvailable />;
		case "failed":
			return <ErrorLine text={hold.error} />;
		case "ready":
			return <Project held={hold.held} route={route} workspace={workspace} />;
	}
}

function Project({
	held,
	route,
	workspace,
}: {
	readonly held: ProjectHeld;
	readonly route: Route;
	readonly workspace: WorkspaceId;
}) {
	const { t } = useMessages(messages);
	const narrow = useNarrowViewport();
	const { conversation, paused } = held.data;
	const waiting = useWaiting(workspace, held);
	// Beside the conversation it starts open; on a phone the conversation comes first.
	const [open, setOpen] = useState<boolean>();
	const thread = route.value;
	const shown = thread !== undefined || (open ?? !narrow);
	const { go } = route;
	const openHere = useCallback((next: SessionId) => go(next), [go]);
	const toggle = () => {
		if (thread !== undefined) route.go(undefined);
		setOpen(!shown);
	};
	return (
		<div className={styles.page} data-narrow={narrow ? "" : undefined} data-project={workspace}>
			{narrow && shown ? null : (
				<section aria-label={t("conversation")} className={styles.conversation}>
					{paused ? <Paused held={held} /> : null}
					<div className={styles.bar}>
						<Text className={styles.goal}>{held.data.goal}</Text>
						{shown ? null : (
							<Button
								data-project-overview=""
								hierarchy="tertiary"
								iconStart={<DockToRightIcon />}
								onClick={toggle}
							>
								{t("overview")}
								{waiting ? <i aria-label={t("waiting")} className={styles.dot} role="img" /> : null}
							</Button>
						)}
					</div>
					{conversation === null ? (
						<Text className={styles.quiet}>{t("making")}</Text>
					) : (
						<div className={styles.frame}>
							<OpenThreadHere.Provider value={openHere}>
								<SessionFrame session={conversation} />
							</OpenThreadHere.Provider>
						</div>
					)}
				</section>
			)}
			{shown ? (
				<aside aria-label={t("overview")} className={styles.overview} data-project-overview="open">
					{thread === undefined ? (
						<Overview held={held} onClose={toggle} route={route} workspace={workspace} />
					) : (
						<OpenThread route={route} thread={thread} />
					)}
				</aside>
			) : null}
		</div>
	);
}

/** Why nothing runs, and Resume. */
function Paused({ held }: { readonly held: ProjectHeld }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const edit = held.can.edit;
	return (
		<div className={styles.paused} data-project-paused="">
			<Text>{t("paused")}</Text>
			{edit === undefined ? null : (
				<Button
					hierarchy="secondary"
					onClick={() => action.run((ctx) => edit.setPaused({ paused: false }, ctx))}
					pending={action.pending}
				>
					{t("resume")}
				</Button>
			)}
			<ErrorLine text={action.error} />
		</div>
	);
}

/** A thread in the Overview's place, whole. */
function OpenThread({ thread, route }: { readonly thread: SessionId; readonly route: Route }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	return (
		<>
			<div className={styles.bar}>
				<Button hierarchy="tertiary" iconStart={<ArrowBackIcon />} onClick={() => route.go(undefined)}>
					{t("back")}
				</Button>
				<IconButton
					aria-label={t("openAlone")}
					hierarchy="tertiary"
					onClick={() => links.open({ kind: "workspace", workspace: thread })}
				>
					<OpenInNewIcon />
				</IconButton>
			</div>
			<div className={styles.frame}>
				<SessionFrame session={thread} />
			</div>
		</>
	);
}

const TABS = ["threads", "context", "scheduled", "settings"] as const;
type Tab = (typeof TABS)[number];

function Overview({
	held,
	route,
	workspace,
	onClose,
}: {
	readonly held: ProjectHeld;
	readonly route: Route;
	readonly workspace: WorkspaceId;
	readonly onClose: () => void;
}) {
	const { t } = useMessages(messages);
	const [tab, setTab] = useState<Tab>("threads");
	return (
		<Tabs.Root className={styles.tabs} onValueChange={(value) => setTab(value as Tab)} value={tab}>
			<div className={styles.bar}>
				<Tabs.List aria-label={t("overview")}>
					{TABS.map((one) => (
						<Tabs.Tab key={one} value={one}>
							{t(one)}
						</Tabs.Tab>
					))}
					<Tabs.Indicator />
				</Tabs.List>
				<IconButton aria-label={t("hideOverview")} hierarchy="tertiary" onClick={onClose}>
					<DockToRightIcon />
				</IconButton>
			</div>
			<div className={styles.scroll}>
				{tab === "threads" ? (
					<ThreadsTab held={held} onOpen={(thread) => route.go(thread)} workspace={workspace} />
				) : tab === "context" ? (
					<ContextTab held={held} workspace={workspace} />
				) : tab === "scheduled" ? (
					<ScheduledTab held={held} />
				) : (
					<ProjectSettings held={held} workspace={workspace} />
				)}
			</div>
		</Tabs.Root>
	);
}

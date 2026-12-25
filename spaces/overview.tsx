// The Overview, a pane beside a Space's conversation: its threads by what they need, its context, its schedules, its
// settings. A thread opens in its place, whole: its transcript, approvals and composer.

import { Button, IconButton, Tabs, Text } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import {
	ArrowBackIcon,
	ErrorLine,
	OpenInNewIcon,
	type RouteShape,
	useAction,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { SessionFrame } from "@earendil-works/pi-roam/v1/web/coding";
import type { SidePartProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { useState } from "react";
import { ContextTab } from "./context-tab.tsx";
import { messages } from "./messages.ts";
import { ScheduledTab } from "./scheduled-tab.tsx";
import styles from "./space.module.css";
import { SpaceSettings } from "./space-settings.tsx";
import { ThreadsTab } from "./threads-tab.tsx";
import { type SpaceHeld, useSpace } from "./use-space.ts";

/** The pane's piece of the address: the thread open in it, none its list. */
export const overviewRoute: RouteShape<SessionId | undefined> = {
	parse: (segments) => {
		const [part, thread, ...more] = segments;
		if (part === undefined) return { value: undefined, inner: [] };
		// Cast: an id typed into the address; a session that isn't there shows as not available.
		if (part !== "thread" || thread === undefined || more.length > 0) return undefined;
		return { value: thread as SessionId, inner: [] };
	},
	format: (thread) => (thread === undefined ? [] : ["thread", thread]),
};

export function Overview({ session, route }: SidePartProps<SessionId | undefined>) {
	const { t } = useMessages(messages);
	const space = useSpace(session);
	const thread = route.value;
	if (space.kind === "loading") return null;
	if (space.kind === "failed") return <ErrorLine text={space.error} />;
	if (space.kind === "none") return <Text className={styles.quiet}>{t("noSpace")}</Text>;
	return (
		<div className={styles.pane} data-space-overview="">
			{space.held.data.paused ? <Paused held={space.held} /> : null}
			{thread === undefined ? (
				<Lists held={space.held} onOpen={(next) => route.go(next)} session={session} />
			) : (
				<OpenThread onBack={() => route.go(undefined)} thread={thread} />
			)}
		</div>
	);
}

/** Why nothing runs, and Resume. */
function Paused({ held }: { readonly held: SpaceHeld }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const edit = held.can.edit;
	return (
		<div className={styles.paused} data-space-paused="">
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

/** A thread in the lists' place, whole. */
function OpenThread({ thread, onBack }: { readonly thread: SessionId; readonly onBack: () => void }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	return (
		<>
			<div className={styles.bar}>
				<Button hierarchy="tertiary" iconStart={<ArrowBackIcon />} onClick={onBack}>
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

function Lists({
	held,
	session,
	onOpen,
}: {
	readonly held: SpaceHeld;
	readonly session: SessionId;
	readonly onOpen: (thread: SessionId) => void;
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
			</div>
			<div className={styles.scroll}>
				{tab === "threads" ? (
					<ThreadsTab held={held} onOpen={onOpen} />
				) : tab === "context" ? (
					<ContextTab held={held} />
				) : tab === "scheduled" ? (
					<ScheduledTab held={held} />
				) : (
					<SpaceSettings held={held} session={session} />
				)}
			</div>
		</Tabs.Root>
	);
}

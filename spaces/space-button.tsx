// The Space in a session's composer: in a Space, Overview, which opens its pane (by itself the first time, never on a
// phone, where the pane would cover the chat); in a thread, the way to its Space.

import { Button } from "@earendil-works/elanor-react";
import { sessionOf } from "@earendil-works/pi-roam/v1";
import {
	CallSplitIcon,
	useLinks,
	useMessages,
	useNarrowViewport,
	usePageSlot,
	useThing,
	useThings,
} from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect } from "react";
import { ThreadKind, type ThreadThingId } from "./contract.ts";
import { messages } from "./messages.ts";
import { OpenedByItself, OverviewPane } from "./own.web.ts";
import styles from "./space.module.css";
import { grouped } from "./threads-tab.tsx";
import { useSpace } from "./use-space.ts";

type Session = NonNullable<ComposerButtonProps["where"]["session"]>;

export function SpaceButton({ where }: ComposerButtonProps) {
	return where.session === undefined ? null : <InSession session={where.session} />;
}

function InSession({ session }: { readonly session: Session }) {
	const space = useSpace(session);
	if (space.kind === "ready") return <OverviewButton session={session} waiting={waits(space.held.data.threads)} />;
	return space.kind === "none" ? <ToSpace session={session} /> : null;
}

/** The buttons' icon, standing on their words' baseline, as the footer lines up its parts. */
function ButtonIcon() {
	return (
		<span className={styles.buttonIcon}>
			<CallSplitIcon />
		</span>
	);
}

/** Whether a thread waits on the person. */
function waits(threads: Parameters<typeof grouped>[0]): boolean {
	return grouped(threads).get("waiting")!.length > 0;
}

function OverviewButton({ session, waiting }: { readonly session: Session; readonly waiting: boolean }) {
	const { t } = useMessages(messages);
	const side = useSessionSide();
	const narrow = useNarrowViewport();
	const [opened, setOpened] = usePageSlot(OpenedByItself, session);
	useEffect(() => {
		if (side === undefined || narrow || opened) return;
		setOpened(true);
		side.open(OverviewPane, undefined, { focus: false });
	}, [side, narrow, opened, setOpened]);
	if (side === undefined) return null;
	return (
		<Button
			data-space-button=""
			hierarchy="tertiary"
			iconStart={<ButtonIcon />}
			onClick={() => side.open(OverviewPane)}
		>
			{t("overview")}
			{waiting ? <i aria-label={t("waiting")} className={styles.dot} role="img" /> : null}
		</Button>
	);
}

const THREAD_READ = ["space"] as const;

/** In a thread: opens its Space. Nothing in any other session. */
function ToSpace({ session }: { readonly session: Session }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const things = useThings(session, { kind: ThreadKind });
	const own = things.kind === "ready" ? things.rows.find((row) => row.from === null) : undefined;
	// Cast: the list was asked for this kind alone.
	const hold = useThing(ThreadKind, session, own?.thing as ThreadThingId | undefined, THREAD_READ);
	const space = hold.kind === "ready" ? hold.held.data.space : null;
	if (space === null) return null;
	return (
		<Button
			data-space-of-thread=""
			hierarchy="tertiary"
			iconStart={<ButtonIcon />}
			onClick={() => links.open({ kind: "workspace", workspace: sessionOf(space.session) })}
		>
			{t("openSpace")}
		</Button>
	);
}

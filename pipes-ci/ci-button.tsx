// CI in the composer's footer, in the Pipes project only: how the CI stands, and a press shows the pane (before a session
// exists, GitHub's Actions page). In a session it also opens the pane at the right by itself, once per session and never
// on a phone, where the pane would cover the chat.

import { Button, ButtonLink } from "@earendil-works/elanor-react";
import { useHeld, useLocate, useMe, useMessages, useNarrowViewport, usePageSlot } from "@earendil-works/pi-roam/v1/web";
import { type ComposerButtonProps, type SessionSide, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { useEffect, useMemo } from "react";
import { messages } from "./messages.ts";
import { OutcomeMark } from "./outcome-mark.tsx";
import { isActive, type Outcome, PIPES_PROJECT, PipesCi, REPOSITORY, type Run } from "./own.ts";
import { CiPaneToken, OpenedByItself } from "./own.web.ts";

const NO_PARAMS = {};
const READ = ["ci"] as const;

/** The button, for an owner in the Pipes project (see the file's head). */
export function CiButton({ where }: ComposerButtonProps) {
	const me = useMe();
	const target = useMemo(() => ({ kind: "workspace", workspace: where.workspace }) as const, [where.workspace]);
	const located = useLocate(target);
	const inPipes = located.kind === "ready" && located.path.some((row) => row.workspace === PIPES_PROJECT);
	if (!inPipes || me?.kind !== "person" || !me.owner) return null;
	return where.session === undefined ? <ActionsLink /> : <PaneButton session={where.session} />;
}

function ActionsLink() {
	const { t } = useMessages(messages);
	const outcome = useStanding();
	return (
		<ButtonLink
			hierarchy="tertiary"
			href={`https://github.com/${REPOSITORY}/actions`}
			iconStart={outcome === undefined ? undefined : <OutcomeMark outcome={outcome} />}
			rel="noreferrer"
			target="_blank"
		>
			{t("ci")}
		</ButtonLink>
	);
}

function PaneButton({ session }: { readonly session: string }) {
	const { t } = useMessages(messages);
	const side = useSessionSide();
	const outcome = useStanding();
	useOpensByItself(session, side);
	if (side === undefined) return null;
	return (
		<Button
			data-pipes-ci-button=""
			hierarchy="tertiary"
			iconStart={outcome === undefined ? undefined : <OutcomeMark outcome={outcome} />}
			onClick={() => side.open(CiPaneToken)}
		>
			{t("ci")}
		</Button>
	);
}

/** Opens the pane in `session` the first time it shows on this device, the focus left in the chat. */
function useOpensByItself(session: string, side: SessionSide | undefined): void {
	const narrow = useNarrowViewport();
	const [opened, setOpened] = usePageSlot(OpenedByItself, session);
	useEffect(() => {
		if (side === undefined || narrow || opened) return;
		setOpened(true);
		side.open(CiPaneToken, undefined, { focus: false });
	}, [side, narrow, opened, setOpened]);
}

/** How the CI stands now; undefined while it isn't known: the button then has no mark, not an empty place for one. */
function useStanding(): Outcome | undefined {
	const hold = useHeld(PipesCi, NO_PARAMS, READ);
	return hold.kind === "ready" ? standing(hold.held.data.ci.runs) : undefined;
}

/** How the CI stands: an active run's outcome while there is one (a running one first), else the newest run's. */
export function standing(runs: readonly Run[]): Outcome | undefined {
	const run = runs.find((each) => each.outcome === "running") ?? runs.find(isActive) ?? runs[0];
	return run?.outcome;
}

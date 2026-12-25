// "Session or Space", under the composer of every start screen: Session is what Pi starts with; Space puts the block that
// makes one in the place of Pi's own, on the same screen (`StartSwap`, drawn by the page, so no event of the one reaches
// the other). What is written stays: both keep one draft per place.
//
// Pi has no public way to stand in for its start composer, so the block is found by a mark on the page
// (`data-coding-start-composer`). Should an update change it, Space opens the same block as a screen of its own instead.

import { SegmentedControl } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import { CodingApp } from "@earendil-works/pi-roam/v1/coding";
import { createPortal, homePath, navigate, useLinks, useMessages, useWorkspace } from "@earendil-works/pi-roam/v1/web";
import type { ComposerButtonProps } from "@earendil-works/pi-roam/v1/web/transcript";
import { createContext, useContext, useEffect, useRef, useSyncExternalStore } from "react";
import { NewSpaceView } from "./contract.ts";
import { messages } from "./messages.ts";
import { NEW_SPACE_READ, NewSpaceBlock } from "./new-space.tsx";

/** Pi's own block on a start screen. */
const PI_BLOCK = "[data-coding-start-composer]";

/** The start screen that makes a Space now: its place, and the element standing where Pi's block was. */
type Swap = { readonly place: WorkspaceId; readonly host: HTMLElement; readonly back: () => void };

let swap: Swap | undefined;
const told = new Set<() => void>();
function setSwap(next: Swap | undefined): void {
	swap = next;
	for (const tell of told) tell();
}
const useSwap = () =>
	useSyncExternalStore(
		(tell) => {
			told.add(tell);
			return () => told.delete(tell);
		},
		() => swap,
	);

/** How the block that makes a Space goes back to a session; none: the switch is Pi's own block's. */
export const BackToSession = createContext<(() => void) | undefined>(undefined);

/** The switch, for a composer that starts a session; nothing in a session's own. */
export function StartSwitch({ where }: ComposerButtonProps) {
	const back = useContext(BackToSession);
	if (where.session !== undefined) return null;
	return back === undefined ? <InPiBlock place={where.workspace} /> : <Switch onPick={back} value="space" />;
}

function InPiBlock({ place }: { readonly place: WorkspaceId }) {
	const links = useLinks();
	const at = useRef<HTMLSpanElement>(null);
	// Another place, or the screen gone: Pi's block is back.
	// biome-ignore lint/correctness/useExhaustiveDependencies: the place is the reason to go back.
	useEffect(() => () => swap?.back(), [place]);
	const toSpace = () => {
		const block = at.current?.closest<HTMLElement>(PI_BLOCK);
		if (block === null || block === undefined)
			return links.open({ kind: "workspace", workspace: place }, { kind: "view", view: NewSpaceView });
		const host = document.createElement("div");
		block.after(host);
		block.style.display = "none";
		setSwap({
			place,
			host,
			back: () => {
				setSwap(undefined);
				block.style.display = "";
				host.remove();
			},
		});
	};
	return (
		<span ref={at}>
			<Switch onPick={toSpace} value="session" />
		</span>
	);
}

function Switch({ value, onPick }: { readonly value: "session" | "space"; readonly onPick: () => void }) {
	const { t } = useMessages(messages);
	return (
		<SegmentedControl.Root
			aria-label={t("startAs")}
			data-space-switch={value}
			density="compact"
			// One is always on: a press on the one that is answers none.
			onValueChange={([next]) => {
				if (next !== undefined && next !== value) onPick();
			}}
			value={[value]}
		>
			<SegmentedControl.Item title={t("sessionHint")} value="session">
				{t("session")}
			</SegmentedControl.Item>
			<SegmentedControl.Item title={t("spaceHint")} value="space">
				{t("space")}
			</SegmentedControl.Item>
		</SegmentedControl.Root>
	);
}

/** Draws the block that makes a Space where the switch put it: a component of the page's life. */
export function StartSwap() {
	const now = useSwap();
	return now === undefined ? null : <Swapped key={now.place} {...now} />;
}

function Swapped({ place, host, back }: Swap) {
	const held = useWorkspace(place, NEW_SPACE_READ);
	if (held.kind !== "ready") return null;
	return createPortal(
		<BackToSession.Provider value={back}>
			<NewSpaceBlock held={held.held} onStarted={back} place={place} />
		</BackToSession.Provider>,
		host,
	);
}

/** Opens Pi's start screen at `place`: Back from the screen of its own. */
export function openStart(place: WorkspaceId): void {
	navigate(homePath(["~new", place], CodingApp));
}

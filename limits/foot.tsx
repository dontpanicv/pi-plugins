// The sidebar's foot: the limits' row over Pi Roam's own controls. A replacement of `RailFootView` gets the foot's model
// and not the built-in view, so the controls are drawn here again as Pi Roam 1.10 draws them (its
// `plugins/coding/rail-foot-view.tsx`), with its words, order and `data-` marks.

import { IconButton, type IconButtonProps, Sidebar, Stack, Tooltip } from "@earendil-works/elanor-react";
import { messages as coding } from "@earendil-works/pi-roam/v1/coding";
import {
	DockToRightIcon,
	homePath,
	InboxIcon,
	PiMark,
	SettingsIcon,
	useLinkHref,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import type { RailFootModel } from "@earendil-works/pi-roam/v1/web/coding";
import type { ReactNode } from "react";
import styles from "./foot.module.css";
import { LimitsRow } from "./limits-row.tsx";

type Side = "top" | "inline-end";
type Things = RailFootModel["things"]["shown"];

/** The foot over `model` (see the file's head). */
export function Foot({ model }: { readonly model: RailFootModel }) {
	const { frame } = model;
	const compact = frame.kind === "sidebar" && frame.collapsed;
	const side: Side = compact ? "inline-end" : "top";
	return (
		<div
			className={styles.foot}
			data-coding-rail-foot=""
			data-frame={frame.kind === "drawer" ? "drawer" : compact ? "compact" : "sidebar"}
		>
			<LimitsRow compact={compact} />
			<Controls compact={compact} model={model} side={side} />
		</div>
	);
}

function Controls({
	model: { frame, settings, inbox, things },
	compact,
	side,
}: {
	readonly model: RailFootModel;
	readonly compact: boolean;
	readonly side: Side;
}) {
	const { t } = useMessages(coding);
	const href = useLinkHref();
	const inboxButton =
		inbox === undefined ? null : (
			<FootButton
				aria-current={inbox.pressed ? "page" : undefined}
				aria-pressed={inbox.pressed}
				data-coding-inbox-entry=""
				label={inbox.label}
				onClick={inbox.toggle}
				side={side}
				tip={inbox.tip}
			>
				<span className={styles.inboxGlyph}>
					<InboxIcon />
					{inbox.waiting ? (
						<span aria-hidden="true" className={styles.inboxDot} data-coding-inbox-badge="" />
					) : null}
				</span>
			</FootButton>
		);
	const gear =
		settings === undefined ? null : (
			<FootButton
				aria-pressed={settings.pressed}
				data-coding-pi-settings={settings.pressed ? "on" : "off"}
				label={t("settings")}
				onClick={settings.toggle}
				side={side}
			>
				<SettingsIcon />
			</FootButton>
		);
	const mark = (
		<Tooltip.Root>
			<Tooltip.Trigger
				render={
					// biome-ignore lint/a11y/useAnchorContent: the trigger renders the mark inside it; the label names it.
					<a aria-label={t("home")} className={styles.mark} data-coding-pi-mark="" href={href(homePath([]))} />
				}
			>
				<PiMark size={20} />
			</Tooltip.Trigger>
			<Tip side={side}>{t("home")}</Tip>
		</Tooltip.Root>
	);
	const turn = TURN[things.shown];
	// The collapse control keeps its place among the children in both states, so React keeps the element and its focus.
	return (
		<Stack align="center" className={styles.controls} direction={compact ? "column" : "row"} gap="small">
			{compact ? null : mark}
			{compact ? inboxButton : null}
			{compact ? gear : null}
			{frame.kind === "sidebar" ? (
				<Sidebar.Trigger
					aria-expanded={!compact}
					aria-label={t(compact ? "expandRail" : "collapseRail")}
					// biome-ignore lint/a11y/useValidAriaValues: aria-expanded says it; Elanor's own toggle state is left out.
					aria-pressed={undefined}
					className={styles.collapse}
					data-coding-rail-collapse=""
				>
					<DockToRightIcon aria-hidden="true" />
				</Sidebar.Trigger>
			) : null}
			{compact ? mark : null}
			{compact ? null : inboxButton}
			{compact ? null : (
				<FootButton
					data-coding-things-switch={things.shown}
					label={t(turn.label)}
					onClick={() => things.show(turn.next)}
					side="top"
				>
					<svg aria-hidden="true" fill="currentColor" height={20} viewBox="0 -960 960 960" width={20}>
						<path d={turn.icon} />
					</svg>
				</FootButton>
			)}
			{compact ? null : gear}
		</Stack>
	);
}

/** The things switch in each state: what a press shows next, its label, and its icon (one, two or three layers). */
const TURN = {
	none: {
		next: "content",
		label: "showContent",
		icon: "M480 -216L144 -480L480 -744L816 -480ZM480 -308L698.9 -480L480 -652L261.1 -480Z",
	},
	content: {
		next: "all",
		label: "showAllThings",
		icon: "M480 -312L144 -576L480 -840L816 -576ZM480 -404L698.9 -576L480 -748L261.1 -576ZM480 -120L144 -384L202 -430L480 -211.6L758 -430L816 -384Z",
	},
	all: {
		next: "none",
		label: "hideThings",
		icon: "M480 -394L180 -630L480 -866L780 -630ZM480 -486L663.1 -630L480 -774L296.9 -630ZM480 -244L180 -480L238 -526L480 -335.6L722 -526L780 -480ZM480 -94L180 -330L238 -376L480 -185.6L722 -376L780 -330Z",
	},
} as const satisfies Record<Things, { readonly next: Things; readonly label: string; readonly icon: string }>;

function FootButton({
	label,
	tip = label,
	side,
	children,
	...props
}: Omit<IconButtonProps, "children" | "density"> & {
	readonly label: string;
	readonly tip?: string;
	readonly side: Side;
	readonly children: ReactNode;
}) {
	return (
		<Tooltip.Root>
			<Tooltip.Trigger render={<IconButton aria-label={label} density="compact" {...props} />}>
				{children}
			</Tooltip.Trigger>
			<Tip side={side}>{tip}</Tip>
		</Tooltip.Root>
	);
}

function Tip({ side, children }: { readonly side: Side; readonly children: ReactNode }) {
	return (
		<Tooltip.Portal>
			<Tooltip.Positioner side={side}>
				<Tooltip.Popup data-coding-tip="">{children}</Tooltip.Popup>
			</Tooltip.Positioner>
		</Tooltip.Portal>
	);
}

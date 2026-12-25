// A Space's own rows: a thread's report, a started thread's card, and the question whether a message may go to
// another Space.

import { Markdown } from "@earendil-works/elanor-markdown/react";
import { Button, FileCard, Stack, Text } from "@earendil-works/elanor-react";
import type { SessionId, Static } from "@earendil-works/pi-roam/v1";
import {
	CallSplitIcon,
	ErrorLine,
	type RequestFormProps,
	useAction,
	useLinks,
	useMessages,
	useThing,
} from "@earendil-works/pi-roam/v1/web";
import { type ItemCall, type ToolCard, useSessionSide } from "@earendil-works/pi-roam/v1/web/transcript";
import { type MessageApproval, type ReportData, type SpaceId, SpaceKind } from "./contract.ts";
import { messages } from "./messages.ts";
import { OverviewPane } from "./own.web.ts";
import styles from "./space.module.css";

/** Opens a thread in the Overview beside the conversation, else on its own (where there is no area for a pane). */
function useOpenThread(): (thread: SessionId) => void {
	const side = useSessionSide();
	const links = useLinks();
	return (thread) =>
		side === undefined ? links.open({ kind: "workspace", workspace: thread }) : side.open(OverviewPane, thread);
}

/** A thread's report: how it ended, its final message folded, and the way into it. */
export function ReportRow({ entry }: { readonly entry: { readonly data: ReportData } }) {
	const { t } = useMessages(messages);
	const open = useOpenThread();
	const { thread, title, outcome, text } = entry.data;
	const said =
		outcome === "finished"
			? t("reportFinished", title)
			: outcome === "failed"
				? t("reportFailed", title)
				: t("reportStopped", title);
	return (
		<div className={styles.report} data-outcome={outcome} data-space-report={thread}>
			<details>
				<summary>{said}</summary>
				<div className={styles.reportText}>
					<Markdown text={text} />
				</div>
			</details>
			<Button aria-label={`${t("openThread")}: ${title}`} hierarchy="tertiary" onClick={() => open(thread)}>
				{t("openThread")}
			</Button>
		</div>
	);
}

/** What a call to start a thread names. */
function titleOf(args: ItemCall["args"]): string | undefined {
	const title = args.kind === "object" ? args.value.title : undefined;
	return typeof title === "string" ? title : undefined;
}

export const startCard: ToolCard = {
	standalone: true,
	describe: ({ args }) => {
		const title = titleOf(args);
		return title === undefined
			? { kind: "agent", verb: messages.message("cardStartedNone") }
			: { kind: "agent", verb: messages.message("cardStarted", title), object: title };
	},
	running: ({ args }) => {
		const title = titleOf(args);
		return title === undefined
			? { kind: "agent", verb: messages.message("cardStartingNone") }
			: { kind: "agent", verb: messages.message("cardStarting", title), object: title };
	},
	summary: (count, place) => ({ message: messages.message("cardStartedTimes", count, place), count }),
	item: ({ call }) => <Started call={call} />,
};

function Started({ call }: { readonly call: ItemCall }) {
	const { t } = useMessages(messages);
	const open = useOpenThread();
	const title = titleOf(call.args);
	const thread = threadIn(call.details);
	if (title === undefined || thread === undefined) return null;
	return (
		<FileCard.Root data-space-started={thread}>
			<FileCard.Icon>
				<CallSplitIcon />
			</FileCard.Icon>
			<FileCard.Title render={<button onClick={() => open(thread)} type="button" />}>{title}</FileCard.Title>
			<FileCard.Description>{t("openThread")}</FileCard.Description>
		</FileCard.Root>
	);
}

function threadIn(details: ItemCall["details"]): SessionId | undefined {
	if (typeof details !== "object" || details === null || !("thread" in details)) return undefined;
	return typeof details.thread === "string" ? (details.thread as SessionId) : undefined;
}

const NOTHING_READ = [] as const;

type FormProps = RequestFormProps<Static<typeof MessageApproval.input>, Static<typeof MessageApproval.answer>>;

/** The message as it would go, and Allow once, Always allow, Deny: allowing sends it, as the person. */
export function MessageForm({ input, workspace, canAnswer, pending, failed, answer, decline }: FormProps) {
	const { t } = useMessages(messages);
	const hold = useThing(SpaceKind, workspace, input.from as SpaceId, NOTHING_READ);
	const action = useAction();
	const steer = hold.kind === "ready" ? hold.held.can.steer : undefined;
	const busy = pending || action.pending;
	const allow = async (always: boolean) => {
		if (steer === undefined) return;
		const sent = await action.run((ctx) =>
			steer.allowMessage({ space: input.to, message: input.message, always }, ctx),
		);
		if (sent.kind === "done") await answer({});
	};
	return (
		<Stack align="stretch" gap="small">
			<Text>{input.toName}</Text>
			<blockquote className={styles.task}>{input.message}</blockquote>
			<ErrorLine text={action.error ?? (failed ? t("approvalTitle") : undefined)} />
			{canAnswer ? (
				<Stack direction="row" gap="small" wrap="wrap">
					<Button disabled={steer === undefined} onClick={() => void allow(false)} pending={busy}>
						{t("allowOnce")}
					</Button>
					<Button disabled={steer === undefined || busy} hierarchy="secondary" onClick={() => void allow(true)}>
						{t("allowAlways")}
					</Button>
					<Button disabled={busy} hierarchy="tertiary" onClick={() => void decline()}>
						{t("deny")}
					</Button>
				</Stack>
			) : null}
		</Stack>
	);
}

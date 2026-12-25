// The Overview's threads, grouped by what they need, and the threads the coordinator suggests.

import { Button, Heading, IconButton, Stack, Text } from "@earendil-works/elanor-react";
import type { SelectionRow, SessionId, WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { SessionSummary } from "@earendil-works/pi-roam/v1/sessions";
import {
	CloseIcon,
	ErrorLine,
	RestartAltIcon,
	TaskAltIcon,
	useAction,
	useMessages,
	useSelection,
} from "@earendil-works/pi-roam/v1/web";
import { markOf, reasonOf, SessionMark } from "@earendil-works/pi-roam/v1/web/sessions";
import { memo, useMemo, useState } from "react";
import { ProjectSessions, type PullRequest, type Suggestion, type Thread } from "./contract.ts";
import { GROUPS, type Group, groupOf } from "./groups.ts";
import { messages } from "./messages.ts";
import styles from "./project.module.css";
import type { ProjectHeld } from "./project-settings.tsx";

/** A session's row as `groupOf` reads it. */
function standing(row: SelectionRow) {
	// Cast: the things layer checks a session's summary against its kind's.
	const summary = row.summary as SessionSummary | null;
	return { attention: row.attention, run: summary?.run ?? "idle" };
}

type Row = { readonly row: SelectionRow<SessionId>; readonly info: Thread | undefined };

/** The project's threads by group; undefined while they load. */
function useThreads(workspace: WorkspaceId, { data: { conversation, threads } }: ProjectHeld) {
	const list = useSelection(ProjectSessions, { workspace });
	const rows = list.kind === "ready" ? list.rows : undefined;
	const groups = useMemo(() => {
		if (rows === undefined) return undefined;
		const known = new Map(threads.map((one) => [one.thread, one]));
		const found = new Map<Group, Row[]>(GROUPS.map((group) => [group, []]));
		for (const row of rows as readonly SelectionRow<SessionId>[]) {
			if (row.row === conversation) continue;
			const info = known.get(row.row);
			found.get(groupOf(standing(row), info))?.push({ row, info });
		}
		return found;
	}, [rows, threads, conversation]);
	return { list, groups };
}

/** Whether a thread waits on the person. */
export function useWaiting(workspace: WorkspaceId, held: ProjectHeld): boolean {
	const { groups } = useThreads(workspace, held);
	return (groups?.get("waiting")?.length ?? 0) > 0;
}

export function ThreadsTab({
	held,
	workspace,
	onOpen,
}: {
	readonly held: ProjectHeld;
	readonly workspace: WorkspaceId;
	readonly onOpen: (thread: SessionId) => void;
}) {
	const { t } = useMessages(messages);
	const { list, groups } = useThreads(workspace, held);
	const more = useAction();
	const [showsResolved, setShowsResolved] = useState(false);
	if (list.kind === "failed") return <ErrorLine text={list.error} />;
	if (groups === undefined) return null;
	const none = GROUPS.every((group) => groups.get(group)!.length === 0);
	return (
		<Stack align="stretch" gap="large">
			{held.data.suggestions.length === 0 ? null : (
				<Suggestions held={held} onOpen={onOpen} suggestions={held.data.suggestions} />
			)}
			{none && held.data.suggestions.length === 0 ? <Text className={styles.quiet}>{t("noThreads")}</Text> : null}
			{GROUPS.map((group) => {
				const rows = groups.get(group)!;
				if (rows.length === 0) return null;
				const folded = group === "resolved" && !showsResolved;
				return (
					<section aria-label={t(group)} className={styles.group} data-project-group={group} key={group}>
						<Heading level={3} className={styles.groupTitle}>
							{group === "resolved" ? (
								<button
									aria-expanded={!folded}
									className={styles.fold}
									onClick={() => setShowsResolved(folded)}
									type="button"
								>
									{t(group)} <span className={styles.count}>{rows.length}</span>
								</button>
							) : (
								<>
									{t(group)} <span className={styles.count}>{rows.length}</span>
								</>
							)}
						</Heading>
						{folded
							? null
							: rows.map(({ row, info }) => (
									<ThreadRow held={held} info={info} key={row.row} onOpen={onOpen} row={row} />
								))}
					</section>
				);
			})}
			{list.kind === "ready" && list.moreAfter ? (
				<Button hierarchy="tertiary" onClick={() => more.run((ctx) => list.more(ctx))} pending={more.pending}>
					{t("moreThreads")}
				</Button>
			) : null}
			<ErrorLine text={more.error} />
		</Stack>
	);
}

const ThreadRow = memo(function ThreadRow({
	row,
	info,
	held,
	onOpen,
}: Row & { readonly held: ProjectHeld; readonly onOpen: (thread: SessionId) => void }) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const steer = held.can.steer;
	const resolved = (info?.resolvedAt ?? 0) > 0;
	const label = t(resolved ? "reopen" : "resolve");
	return (
		<div className={styles.thread} data-project-thread={row.row}>
			<button className={styles.threadOpen} onClick={() => onOpen(row.row)} type="button">
				<SessionMark reason={reasonOf(row)} status={markOf(row)} />
				<span className={styles.threadName}>{row.name}</span>
			</button>
			{info?.pr ? <PullRequestLink pr={info.pr} /> : null}
			{steer === undefined || info === undefined ? null : (
				<IconButton
					aria-label={`${label}: ${row.name}`}
					hierarchy="tertiary"
					onClick={() => action.run((ctx) => steer.resolve({ thread: row.row, resolved: !resolved }, ctx))}
					disabled={action.pending}
					title={label}
				>
					{resolved ? <RestartAltIcon /> : <TaskAltIcon />}
				</IconButton>
			)}
			<ErrorLine text={action.error} />
		</div>
	);
});

/** A pull request's number, and what its checks say. */
function PullRequestLink({ pr }: { readonly pr: PullRequest }) {
	const { t } = useMessages(messages);
	const says =
		pr.state === "merged"
			? t("merged")
			: pr.draft
				? t("draft")
				: pr.checks === "failing"
					? t("checksFailing")
					: pr.checks === "pending"
						? t("checksPending")
						: pr.checks === "passing"
							? t("checksPassing")
							: "";
	return (
		<a
			className={styles.pr}
			data-checks={pr.state === "open" ? pr.checks : undefined}
			href={pr.url}
			rel="noreferrer"
			target="_blank"
			title={pr.title}
		>
			#{pr.number}
			{says === "" ? null : <small>{says}</small>}
		</a>
	);
}

function Suggestions({
	held,
	suggestions,
	onOpen,
}: {
	readonly held: ProjectHeld;
	readonly suggestions: readonly Suggestion[];
	readonly onOpen: (thread: SessionId) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const steer = held.can.steer;
	const startAll = () =>
		steer === undefined
			? undefined
			: action.run(async (ctx) => {
					for (const { suggestion } of suggestions) await steer.startSuggestion({ suggestion }, ctx);
				});
	return (
		<section aria-label={t("suggested")} className={styles.group} data-project-group="suggested">
			<Heading level={3} className={styles.groupTitle}>
				{t("suggested")} <span className={styles.count}>{suggestions.length}</span>
			</Heading>
			{suggestions.map((one) => (
				<SuggestionRow held={held} key={one.suggestion} onOpen={onOpen} suggestion={one} />
			))}
			{steer === undefined || suggestions.length < 2 ? null : (
				<Button hierarchy="secondary" onClick={startAll} pending={action.pending}>
					{t("startAll")}
				</Button>
			)}
			<ErrorLine text={action.error} />
		</section>
	);
}

function SuggestionRow({
	held,
	suggestion: { suggestion, title, task },
	onOpen,
}: {
	readonly held: ProjectHeld;
	readonly suggestion: Suggestion;
	readonly onOpen: (thread: SessionId) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const steer = held.can.steer;
	const start = async () => {
		if (steer === undefined) return;
		const started = await action.run((ctx) => steer.startSuggestion({ suggestion }, ctx));
		if (started.kind === "done") onOpen(started.value.thread);
	};
	return (
		<div className={styles.suggestion} data-project-suggestion={suggestion}>
			<details>
				<summary>{title}</summary>
				<Text className={styles.task}>{task}</Text>
			</details>
			{steer === undefined ? null : (
				<>
					<Button
						aria-label={`${t("start")}: ${title}`}
						hierarchy="secondary"
						onClick={start}
						pending={action.pending}
					>
						{t("start")}
					</Button>
					<IconButton
						aria-label={`${t("dismiss")}: ${title}`}
						hierarchy="tertiary"
						onClick={() => action.run((ctx) => steer.dismissSuggestion({ suggestion }, ctx))}
					>
						<CloseIcon />
					</IconButton>
				</>
			)}
			<ErrorLine text={action.error} />
		</div>
	);
}

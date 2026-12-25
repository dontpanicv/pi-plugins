// The Overview's threads, grouped by what they need, and the threads the Space suggests.

import { Button, Heading, IconButton, Stack, Text } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import {
	CloseIcon,
	ErrorLine,
	RestartAltIcon,
	TaskAltIcon,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { WorkingMark } from "@earendil-works/pi-roam/v1/web/transcript";
import { useMemo, useState } from "react";
import type { PullRequest, Suggestion, Thread } from "./contract.ts";
import { GROUPS, type Group, groupOf } from "./groups.ts";
import { messages } from "./messages.ts";
import styles from "./space.module.css";
import type { SpaceHeld } from "./use-space.ts";

/** The threads by group, each group the last touched first; the archived left out. */
export function grouped(threads: readonly Thread[]): ReadonlyMap<Group, readonly Thread[]> {
	const found = new Map<Group, Thread[]>(GROUPS.map((group) => [group, []]));
	for (const one of [...threads].sort((a, b) => b.touchedAt - a.touchedAt))
		if (!one.archived) found.get(groupOf(one, one))?.push(one);
	return found;
}

export function ThreadsTab({
	held,
	onOpen,
}: {
	readonly held: SpaceHeld;
	readonly onOpen: (thread: SessionId) => void;
}) {
	const { t } = useMessages(messages);
	const { threads, suggestions } = held.data;
	const groups = useMemo(() => grouped(threads), [threads]);
	const [showsResolved, setShowsResolved] = useState(false);
	const none = GROUPS.every((group) => groups.get(group)!.length === 0);
	return (
		<Stack align="stretch" gap="large">
			{suggestions.length === 0 ? null : <Suggestions held={held} onOpen={onOpen} suggestions={suggestions} />}
			{none && suggestions.length === 0 ? <Text className={styles.quiet}>{t("noThreads")}</Text> : null}
			{GROUPS.map((group) => {
				const rows = groups.get(group)!;
				if (rows.length === 0) return null;
				const folded = group === "resolved" && !showsResolved;
				const title = (
					<>
						{t(group)} <span className={styles.count}>{rows.length}</span>
					</>
				);
				return (
					<section aria-label={t(group)} className={styles.group} data-space-group={group} key={group}>
						<Heading className={styles.groupTitle} level={3}>
							{group === "resolved" ? (
								<button
									aria-expanded={!folded}
									className={styles.fold}
									onClick={() => setShowsResolved(folded)}
									type="button"
								>
									{title}
								</button>
							) : (
								title
							)}
						</Heading>
						{folded
							? null
							: rows.map((one) => <ThreadRow held={held} key={one.thread} onOpen={onOpen} thread={one} />)}
					</section>
				);
			})}
		</Stack>
	);
}

function ThreadRow({
	thread: { thread, title, run, pr, resolvedAt },
	held,
	onOpen,
}: {
	readonly thread: Thread;
	readonly held: SpaceHeld;
	readonly onOpen: (thread: SessionId) => void;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const steer = held.can.steer;
	const resolved = resolvedAt > 0;
	const label = t(resolved ? "reopen" : "resolve");
	return (
		<div className={styles.thread} data-space-thread={thread}>
			<button className={styles.threadOpen} onClick={() => onOpen(thread)} type="button">
				<span className={styles.threadName}>{title}</span>
				{run === "busy" ? <WorkingMark working /> : null}
			</button>
			{pr === null ? null : <PullRequestLink pr={pr} />}
			{steer === undefined ? null : (
				<IconButton
					aria-label={`${label}: ${title}`}
					disabled={action.pending}
					hierarchy="tertiary"
					onClick={() => action.run((ctx) => steer.resolve({ thread, resolved: !resolved }, ctx))}
					title={label}
				>
					{resolved ? <RestartAltIcon /> : <TaskAltIcon />}
				</IconButton>
			)}
			<ErrorLine text={action.error} />
		</div>
	);
}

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
	readonly held: SpaceHeld;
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
		<section aria-label={t("suggested")} className={styles.group} data-space-group="suggested">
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
	readonly held: SpaceHeld;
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
		<div className={styles.suggestion} data-space-suggestion={suggestion}>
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

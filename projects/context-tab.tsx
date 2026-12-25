// The Overview's context: the files the threads left for the person, and the project's other things (its memory, its
// documents, its session defaults), each a link to it.

import { Button, ButtonLink, Heading, InlineCode, Stack, Text } from "@earendil-works/elanor-react";
import { compareNames, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import { ErrorLine, useAction, useLinks, useMessages, useThings } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useMemo, useState } from "react";
import { CoordinatorKind, type ProjectFile } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./project.module.css";
import type { ProjectHeld } from "./project-settings.tsx";

export function ContextTab({ held, workspace }: { readonly held: ProjectHeld; readonly workspace: WorkspaceId }) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const things = useThings(workspace);
	const own = useMemo(
		() =>
			things.kind === "ready"
				? things.rows.filter((row) => row.from === null && row.kind !== CoordinatorKind.name).sort(compareNames)
				: [],
		[things],
	);
	return (
		<Stack align="stretch" gap="large">
			<Files held={held} />
			{own.length === 0 ? null : (
				<section className={styles.group} data-project-things="">
					<Heading level={3} className={styles.groupTitle}>
						{t("context")}
					</Heading>
					{own.map((row) => (
						<ButtonLink
							className={styles.link}
							hierarchy="tertiary"
							href={links.href({ kind: "thing", workspace, thing: row.thing })}
							key={row.thing}
						>
							{row.name}
						</ButtonLink>
					))}
				</section>
			)}
		</Stack>
	);
}

/** The files folder: read when the tab opens and whenever a thread ends or starts. */
function Files({ held }: { readonly held: ProjectHeld }) {
	const { t } = useMessages(messages);
	const listing = useAction(held);
	const reading = useAction(held);
	const [files, setFiles] = useState<readonly ProjectFile[]>();
	const [open, setOpen] = useState<{ readonly path: string; readonly text: string; readonly cut: boolean }>();
	const read = held.can.read;
	const list = useEffectEvent(async () => {
		if (read === undefined) return;
		const found = await listing.overlap((ctx) => read.files({}, ctx));
		if (found.kind === "done") setFiles(found.value);
	});
	const { threads } = held.data;
	// biome-ignore lint/correctness/useExhaustiveDependencies: a change of the threads is the reason to look again.
	useEffect(() => void list(), [threads]);
	const show = async (path: string) => {
		if (read === undefined) return;
		const found = await reading.run((ctx) => read.readFile({ path }, ctx));
		if (found.kind === "done") setOpen({ path, ...found.value });
	};
	return (
		<section className={styles.group} data-project-files="">
			<Heading level={3} className={styles.groupTitle}>
				{t("filesFolder")}
			</Heading>
			<InlineCode className={styles.path}>{held.data.filesFolder}</InlineCode>
			{files?.length === 0 ? <Text className={styles.quiet}>{t("noFiles")}</Text> : null}
			{files?.map(({ path, size }) => (
				<button className={styles.file} key={path} onClick={() => void show(path)} type="button">
					<span className={styles.threadName}>{path}</span>
					<small>{sizeOf(size)}</small>
				</button>
			))}
			<ErrorLine text={listing.error ?? reading.error} />
			{open === undefined ? null : (
				<div className={styles.preview} data-project-file={open.path}>
					<div className={styles.bar}>
						<Text>{open.path}</Text>
						<Button hierarchy="tertiary" onClick={() => setOpen(undefined)}>
							{t("closeFile")}
						</Button>
					</div>
					{open.cut ? <Text className={styles.quiet}>{t("fileCut")}</Text> : null}
					<pre>{open.text}</pre>
				</div>
			)}
		</section>
	);
}

function sizeOf(bytes: number): string {
	if (bytes < 1024) return `${bytes} B`;
	const kib = bytes / 1024;
	return kib < 1024 ? `${Math.round(kib)} KB` : `${(kib / 1024).toFixed(1)} MB`;
}

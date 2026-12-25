// The Overview's context: the files the threads left for the person.

import { Button, Heading, InlineCode, Text } from "@earendil-works/elanor-react";
import { ErrorLine, useAction, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useEffect, useEffectEvent, useState } from "react";
import type { SpaceFile } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./space.module.css";
import type { SpaceHeld } from "./use-space.ts";

/** The files folder: read when the tab opens and whenever a thread ends or starts. */
export function ContextTab({ held }: { readonly held: SpaceHeld }) {
	const { t } = useMessages(messages);
	const listing = useAction(held);
	const reading = useAction(held);
	const [files, setFiles] = useState<readonly SpaceFile[]>();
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
		<section className={styles.group} data-space-files="">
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
				<div className={styles.preview} data-space-file={open.path}>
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

// A memory's view: its switch, its files, and the one open, which a person with Write edits and deletes. On a phone the
// files or the open one, on a wide page both. An open file follows what the agents write until the person types; a save
// over a text that changed meanwhile is refused, never written over it.

import { Button, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import {
	ConfirmPopover,
	ErrorLine,
	type Owned,
	RowList,
	SwitchRow,
	type ThingSettingsProps,
	type ThingViewProps,
	useAction,
	useMessages,
	useNarrowViewport,
} from "@earendil-works/pi-roam/v1/web";
import { useEffect, useState } from "react";
import type { MemoryFile, MemoryKind } from "./contract.ts";
import styles from "./memory.module.css";
import { messages } from "./messages.ts";
import { INDEX, ROOT } from "./paths.ts";

/** What the view reads. */
export const MEMORY_READ = ["enabled", "files"] as const;

/** What the Settings part reads. */
export const SETTINGS_READ = ["enabled"] as const;

type ViewProps = ThingViewProps<typeof MemoryKind, typeof MEMORY_READ, string | undefined>;

/** A memory (see the file's head). */
export function MemoryScreen({ held, route }: ViewProps) {
	const { enabled, files } = held.data;
	const narrow = useNarrowViewport();
	const { t } = useMessages(messages);
	const shown = route.value ?? (narrow ? undefined : INDEX);
	const file = files.find(({ path }) => path === shown);
	return (
		<div className={styles.view} data-memory={narrow ? "phone" : "desktop"}>
			{narrow && shown !== undefined ? null : (
				<div className={styles.side}>
					<Switch enabled={enabled} held={held} readOnly={false} />
					<nav aria-label={t("files")} className={styles.files}>
						{files.map(({ path, bytes }) => (
							<button
								aria-current={path === shown ? "true" : undefined}
								className={styles.row}
								data-memory-file={path}
								key={path}
								onClick={() => route.go(path)}
								type="button"
							>
								<span className={styles.name}>{nameOf(path)}</span>
								<span className={styles.size}>{kilobytes(bytes)}</span>
							</button>
						))}
					</nav>
				</div>
			)}
			{shown === undefined ? null : (
				<div className={styles.open}>
					{narrow ? (
						<Stack align="start">
							<Button hierarchy="tertiary" onClick={() => route.go(undefined)}>
								{t("back")}
							</Button>
						</Stack>
					) : null}
					{file === undefined ? (
						<Text>{t("gone")}</Text>
					) : (
						<OpenFile file={file} held={held} key={file.path} onDeleted={() => route.replace(undefined)} />
					)}
				</div>
			)}
		</div>
	);
}

/** A file open: its text as the agents have it, or as the person is changing it. */
function OpenFile({
	file,
	held,
	onDeleted,
}: {
	readonly file: MemoryFile;
	readonly held: ViewProps["held"];
	readonly onDeleted: () => void;
}) {
	const { t } = useMessages(messages);
	const { read, write } = held.can;
	const [stored, setStored] = useState<{ readonly text: string; readonly rev: string }>();
	// What the person typed, and the text it started from.
	const [draft, setDraft] = useState<{ readonly text: string; readonly rev: string }>();
	const loading = useAction(held);
	const saving = useAction(held);
	const { path, rev, bytes, updatedAt } = file;
	const { overlap } = loading;
	// Read again whenever the file was written (`rev`); an answer to an older question is dropped.
	useEffect(() => {
		if (read === undefined || stored?.rev === rev) return;
		let left = false;
		void overlap((ctx) => read.readFile({ path }, ctx)).then((result) => {
			if (!left && result.kind === "done" && result.value !== null) setStored(result.value);
		});
		return () => {
			left = true;
		};
	}, [path, rev, read, overlap, stored]);
	if (stored === undefined) return <ErrorLine text={loading.error} />;
	const changed = draft !== undefined && draft.rev !== rev && draft.rev !== stored.rev;
	const save = async () => {
		if (write === undefined || draft === undefined) return;
		const sent = draft;
		const result = await saving.run((ctx) => write.saveFile({ path, ...sent }, ctx));
		if (result.kind !== "done" || result.value.kind !== "saved") return;
		const { rev: next } = result.value;
		setStored({ text: sent.text, rev: next });
		// Typed on meanwhile: kept, over what was just saved.
		setDraft((now) => (now === undefined || now.text === sent.text ? undefined : { ...now, rev: next }));
	};
	return (
		<>
			<div className={styles.head}>
				<Text className={styles.title}>{nameOf(path)}</Text>
				<Text className={styles.note}>
					{path === INDEX ? t("index") : t("updated", new Date(updatedAt).toLocaleString())}
				</Text>
			</div>
			{write === undefined ? (
				<Text className={styles.text}>{bytes === 0 ? t("emptyIndex") : stored.text}</Text>
			) : (
				<>
					<TextArea
						aria-label={nameOf(path)}
						className={styles.editor}
						data-memory-editor={path}
						onValueChange={(text: string) =>
							setDraft((now) => (text === stored.text ? undefined : { text, rev: now?.rev ?? stored.rev }))
						}
						placeholder={path === INDEX ? t("emptyIndex") : undefined}
						value={draft?.text ?? stored.text}
					/>
					{changed ? <ErrorLine text={t("changed")} /> : null}
					<div className={styles.acts}>
						<Button disabled={draft === undefined || changed} onClick={save} pending={saving.pending}>
							{t("save")}
						</Button>
						{draft === undefined ? null : (
							<Button hierarchy="secondary" onClick={() => setDraft(undefined)}>
								{t("discard")}
							</Button>
						)}
						<span className={styles.gap} />
						{path === INDEX ? null : (
							<ConfirmPopover
								act={t("delete")}
								data={{ "data-memory-delete-confirm": path }}
								onConfirm={async (ctx) => {
									await write.deleteFile({ path }, ctx);
									onDeleted();
								}}
								text={t("deleteText")}
								title={t("deleteTitle", nameOf(path))}
								trigger={
									<Button data-memory-delete={path} hierarchy="tertiary" semantic="negative">
										{t("delete")}
									</Button>
								}
							/>
						)}
					</div>
				</>
			)}
			<ErrorLine text={saving.error ?? loading.error} />
		</>
	);
}

/** The Settings part: the switch. */
export function MemorySettings({ held, readOnly }: ThingSettingsProps<typeof MemoryKind, typeof SETTINGS_READ>) {
	return <Switch enabled={held.data.enabled} held={held} readOnly={readOnly} />;
}

/** The switch: whether the agents have the memory; without Edit it only says so. */
function Switch({
	enabled,
	held,
	readOnly,
}: {
	readonly enabled: boolean;
	readonly held: Pick<ViewProps["held"], "can"> & Owned;
	readonly readOnly: boolean;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const edit = readOnly ? undefined : held.can.edit;
	return (
		<>
			<RowList>
				<SwitchRow
					checked={enabled}
					data={{ "data-memory-enabled": enabled ? "on" : "off" }}
					description={t("enabledNote")}
					disabled={action.pending}
					label={t("enabled")}
					onChange={
						edit === undefined
							? undefined
							: (on) => void action.run((ctx) => edit.setEnabled({ enabled: on }, ctx))
					}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</>
	);
}

/** `path` as people read it: below the memory's directory. */
function nameOf(path: string): string {
	return path.slice(ROOT.length + 1);
}

/** `bytes` in a word. */
function kilobytes(bytes: number): string {
	return `${(bytes / 1000).toFixed(1)} KB`;
}

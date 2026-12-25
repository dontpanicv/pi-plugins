// The Space's settings: its goal, its instructions, what its threads run on, how it treats pull requests and other
// Spaces, and Pause. The Overview's Settings tab and the space thing's Settings show the same rows.

import { Button, Field, Input, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { SessionId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	ErrorLine,
	RowList,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { useState } from "react";
import { GOAL_MAX, INSTRUCTIONS_MAX, type SpaceKind } from "./contract.ts";
import { messages } from "./messages.ts";
import type { SPACE_READ, SpaceHeld } from "./use-space.ts";

/** The thing's Settings part. */
export function SpaceKindSettings({ held, readOnly }: ThingSettingsProps<typeof SpaceKind, typeof SPACE_READ>) {
	return <SpaceSettings held={held} readOnly={readOnly === true} />;
}

export function SpaceSettings({
	held,
	session,
	readOnly = false,
}: {
	readonly held: SpaceHeld;
	/** Where its threads' models are offered; left out, the model row is left out too. */
	readonly session?: SessionId;
	readonly readOnly?: boolean;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const edit = readOnly ? undefined : held.can.edit;
	const { goal, instructions, linked, watchesPrs, paused } = held.data;
	return (
		<Stack align="stretch" gap="large">
			<Draft
				disabled={edit === undefined}
				hint={t("goalHint")}
				label={t("goal")}
				max={GOAL_MAX}
				onSave={(next) => action.run((ctx) => edit!.setGoal({ goal: next }, ctx))}
				value={goal}
			/>
			<Draft
				disabled={edit === undefined}
				hint={t("instructionsHint")}
				label={t("instructions")}
				max={INSTRUCTIONS_MAX}
				note={t("instructionsNote")}
				onSave={(next) => action.run((ctx) => edit!.setInstructions({ instructions: next }, ctx))}
				rows={12}
				value={instructions}
			/>
			{session === undefined ? null : <ThreadModel held={held} readOnly={readOnly} session={session} />}
			<RowList>
				<SwitchRow
					checked={watchesPrs}
					description={t("watchesPrsNote")}
					disabled={edit === undefined}
					label={t("watchesPrs")}
					onChange={(watches) => void action.run((ctx) => edit!.setWatchesPrs({ watches }, ctx))}
				/>
				<SwitchRow
					checked={linked}
					description={t("linkedNote")}
					disabled={edit === undefined}
					label={t("linked")}
					onChange={(next) => void action.run((ctx) => edit!.setLinked({ linked: next }, ctx))}
				/>
				<SwitchRow
					checked={paused}
					description={t("pauseNote")}
					disabled={edit === undefined}
					label={t("pause")}
					onChange={(next) => void action.run((ctx) => edit!.setPaused({ paused: next }, ctx))}
				/>
			</RowList>
			<ErrorLine text={action.error} />
		</Stack>
	);
}

/** What the threads run on: the Space's own model until one is picked. */
function ThreadModel({
	held,
	session,
	readOnly,
}: {
	readonly held: SpaceHeld;
	readonly session: SessionId;
	readonly readOnly: boolean;
}) {
	const { t } = useMessages(messages);
	const action = useAction(held);
	const offered = useSessionModels(session, "own");
	const edit = readOnly ? undefined : held.can.edit;
	const { threadModel } = held.data;
	const pick = (model: ModelChoice | null) => void action.run((ctx) => edit!.setThreadModel({ model }, ctx));
	return (
		<Field.Root>
			<Field.Label>{t("threadModel")}</Field.Label>
			<Text>{t(threadModel === null ? "threadModelSame" : "threadModelOwn")}</Text>
			{edit === undefined ? null : (
				<Stack align="center" direction="row" gap="small">
					<ModelPicker
						models={offered.kind === "ready" ? offered.rows : undefined}
						onChange={pick}
						value={threadModel}
						variant="ghost"
					/>
					{threadModel === null ? null : (
						<Button hierarchy="tertiary" onClick={() => pick(null)}>
							{t("threadModelReset")}
						</Button>
					)}
				</Stack>
			)}
			<ErrorLine text={action.error} />
		</Field.Root>
	);
}

/** A text saved as the field is left: what was typed stays until the server took it, and a refusal keeps it. */
function Draft({
	label,
	note,
	hint,
	value,
	max,
	rows,
	disabled,
	onSave,
}: {
	readonly label: string;
	readonly note?: string;
	readonly hint: string;
	readonly value: string;
	readonly max: number;
	/** The rows of a text of many lines; none: one line. */
	readonly rows?: number;
	readonly disabled: boolean;
	readonly onSave: (next: string) => Promise<{ readonly kind: string }>;
}) {
	const [draft, setDraft] = useState<string>();
	const save = async () => {
		if (draft === undefined) return;
		if (draft === value) return setDraft(undefined);
		const saved = await onSave(draft);
		if (saved.kind === "done") setDraft((now) => (now === draft ? undefined : now));
	};
	const shared = {
		disabled,
		maxLength: max,
		onBlur: () => void save(),
		placeholder: hint,
		value: draft ?? value,
	};
	return (
		<Field.Root>
			<Field.Label>{label}</Field.Label>
			{rows === undefined ? (
				<Input {...shared} onChange={(event) => setDraft(event.currentTarget.value)} />
			) : (
				<TextArea {...shared} onChange={(event) => setDraft(event.currentTarget.value)} rows={rows} />
			)}
			{note === undefined ? null : <Text>{note}</Text>}
		</Field.Root>
	);
}

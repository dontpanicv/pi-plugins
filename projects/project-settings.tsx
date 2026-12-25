// The project's own settings: its goal, its instructions, how it treats pull requests and other projects, and Pause.
// The model, the folder and who has access are the place's Settings. The Overview's Settings tab and the coordinator
// thing's Settings show the same rows.

import { Button, Field, Input, Stack, Text, TextArea } from "@earendil-works/elanor-react";
import type { WorkspaceId } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	type Held,
	RowList,
	SwitchRow,
	type ThingSettingsProps,
	useAction,
	useLinks,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import { type CoordinatorKind, GOAL_MAX, INSTRUCTIONS_MAX } from "./contract.ts";
import { messages } from "./messages.ts";

/** What the page and the settings read of a project. */
export const PROJECT_READ = [
	"goal",
	"instructions",
	"conversation",
	"paused",
	"linked",
	"watchesPrs",
	"threads",
	"suggestions",
	"schedules",
	"filesFolder",
] as const;

export type ProjectHeld = Held<typeof CoordinatorKind.contract, typeof PROJECT_READ>;

/** The thing's Settings part. */
export function CoordinatorSettings({
	held,
	readOnly,
}: ThingSettingsProps<typeof CoordinatorKind, typeof PROJECT_READ>) {
	return <ProjectSettings held={held} readOnly={readOnly === true} />;
}

export function ProjectSettings({
	held,
	workspace,
	readOnly = false,
}: {
	readonly held: ProjectHeld;
	/** Given where a link to the place's Settings helps. */
	readonly workspace?: WorkspaceId;
	readonly readOnly?: boolean;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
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
			{workspace === undefined ? null : (
				<Button
					hierarchy="secondary"
					onClick={() => links.open({ kind: "workspace", workspace }, { kind: "settings" })}
				>
					{t("placeSettings")}
				</Button>
			)}
			<ErrorLine text={action.error} />
		</Stack>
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

// The make form: what the project is for, the folder it works in, the model of its conversation and threads, whether
// the coordinator looks around first, and Private.

import type { Location, ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import {
	CheckRow,
	ErrorLine,
	InputRow,
	type MakeProps,
	PrivateChoice,
	RowList,
	useMakeState,
	useMessages,
	ValueRow,
} from "@earendil-works/pi-roam/v1/web";
import { ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { LocationPicker, useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import { useState } from "react";
import { GOAL_MAX, type ProjectInput } from "./contract.ts";
import { messages } from "./messages.ts";

export function ProjectMake({ workspace, onState }: MakeProps<ProjectInput>) {
	const { t } = useMessages(messages);
	const offered = useSessionModels(workspace, "new");
	const nearest = useNearestDefaults(workspace);
	const [goal, setGoal] = useState("");
	const [location, setLocation] = useState<Location | null>(null);
	// Untouched, it shows and sends the nearest defaults' model.
	const [picked, setPicked] = useState<ModelChoice | null>();
	const model = picked === undefined ? ((nearest.kind === "ready" ? nearest.defaults?.model : null) ?? null) : picked;
	const [explore, setExplore] = useState(true);
	const [priv, setPrivate] = useState(false);
	useMakeState(onState, () => {
		if (nearest.kind === "loading") return { kind: "waiting" };
		if (nearest.kind === "failed") return { kind: "missing", line: nearest.error };
		if (location === null) return { kind: "missing", line: t("chooseFolder") };
		return {
			kind: "ready",
			input: {
				folder: location.folder,
				machine: location.machine,
				model,
				goal: goal.slice(0, GOAL_MAX),
				explore,
				...(priv ? { private: true } : {}),
			},
		};
	}, [nearest, location, model, goal, explore, priv, t]);
	return (
		<div data-project-make="">
			<RowList>
				<InputRow label={t("goal")} onChange={setGoal} placeholder={t("goalHint")} value={goal} />
				<ValueRow
					control={
						<LocationPicker
							empty={messages.message("chooseFolderShort")}
							look="row"
							onChange={setLocation}
							value={location}
							workspace={workspace}
						/>
					}
					label={t("folder")}
				/>
				<ModelPicker
					models={offered.kind === "ready" ? offered.rows : undefined}
					onChange={setPicked}
					value={model}
					variant="rows"
				/>
				<CheckRow checked={explore} label={t("explore")} onChange={setExplore} />
				<PrivateChoice checked={priv} onChange={setPrivate} />
			</RowList>
			<ErrorLine text={offered.kind === "failed" ? offered.error : undefined} />
		</div>
	);
}

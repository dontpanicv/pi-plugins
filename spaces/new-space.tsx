// The start screen that makes a Space: as Pi's own (the same place, draft and pickers), but the session it makes is a
// Space before its first message reaches it, so that message is already handed to a coordinator.

import { Heading, Text } from "@earendil-works/elanor-react";
import { type Context, sessionOf, type WorkspaceId } from "@earendil-works/pi-roam/v1";
import type { ModelChoice } from "@earendil-works/pi-roam/v1/harness";
import { type LocationChoice, type SendPart, SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import {
	ErrorLine,
	PiMark,
	useHeld,
	useLinks,
	useMessages,
	type WorkspaceViewProps,
} from "@earendil-works/pi-roam/v1/web";
import { firstOffered, ModelPicker, useSessionModels } from "@earendil-works/pi-roam/v1/web/providers";
import { FirstLogin, LocationPicker, useNearestDefaults } from "@earendil-works/pi-roam/v1/web/sessions";
import {
	AttachDrop,
	Composer,
	type ComposerHandle,
	type HandOver,
	type SendHow,
	TranscriptColumn,
} from "@earendil-works/pi-roam/v1/web/transcript";
import { useMemo, useRef, useState } from "react";
import { Spaces } from "./contract.ts";
import { messages } from "./messages.ts";
import styles from "./space.module.css";
import { BackToSession, openStart } from "./start-switch.tsx";

/** What the screen reads of its place: its name. */
export const NEW_SPACE_READ = ["info"] as const;

const NO_PARAMS = {};
const NO_READ = [] as const;

/** The block as a screen of its own (see `start-switch.tsx`: where it can't stand in Pi's). */
export function NewSpace({ workspace, held }: WorkspaceViewProps<typeof NEW_SPACE_READ>) {
	return (
		<BackToSession.Provider value={() => openStart(workspace)}>
			<div className={styles.startScreen}>
				<div className={styles.start}>
					<TranscriptColumn>
						<NewSpaceBlock held={held} key={workspace} place={workspace} />
					</TranscriptColumn>
				</div>
			</div>
		</BackToSession.Provider>
	);
}

/** The question, where it works, and the composer whose first message makes the Space. */
export function NewSpaceBlock({
	place,
	held,
	onStarted,
}: {
	readonly place: WorkspaceId;
	readonly held: WorkspaceViewProps<typeof NEW_SPACE_READ>["held"];
	/** Called once the Space is made, before it opens. */
	readonly onStarted?: () => void;
}) {
	const { t } = useMessages(messages);
	const links = useLinks();
	const spaces = useHeld(Spaces, NO_PARAMS, NO_READ);
	const offered = useSessionModels(place, "new");
	const models = offered.kind === "ready" ? offered.rows : undefined;
	const nearest = useNearestDefaults(place);
	const defaults = nearest.kind === "ready" ? nearest.defaults : undefined;
	const [picked, setPicked] = useState<ModelChoice | null>();
	const model = picked === undefined ? (defaults?.model ?? firstOffered(models)) : picked;
	const [location, setLocation] = useState<LocationChoice>();
	const shown = location ?? defaults?.location ?? null;
	const [asksModel, setAsksModel] = useState(false);
	const composer = useRef<ComposerHandle>(null);
	const where = useMemo(() => ({ workspace: place }), [place]);
	const make = held.can.make;
	const refused =
		make === undefined
			? t("cantStartHere")
			: offered.kind === "failed" || nearest.kind === "failed" || spaces.kind === "failed"
				? [offered, nearest, spaces].flatMap((one) => (one.kind === "failed" ? [one.error] : []))[0]
				: undefined;
	// A refusal before the hand-over puts the message back into the field, with why.
	const send = async (_parts: readonly SendPart[], _how: SendHow, context: Context, handOver?: HandOver) => {
		if (make === undefined) throw new Error(t("cantStartHere"));
		if (nearest.kind !== "ready" || offered.kind !== "ready" || spaces.kind !== "ready")
			throw new Error(refused ?? t("stillLoading"));
		if (model === null) {
			setAsksModel(true);
			throw new Error(t("chooseModelFirst"));
		}
		const { workspace } = await make.makeWorkspace(
			{
				kind: SessionWorkspace.name,
				name: t("sessionName"),
				input: {
					model,
					// As Pi's own screen: Private where the defaults the person reads say so, else the server decides.
					...(defaults?.shared === false ? { shared: false } : {}),
					...(location === undefined ? {} : { location }),
					nameFromFirstMessage: true,
				},
			},
			context,
		);
		const session = sessionOf(workspace);
		await spaces.held.plain.open({ session }, context);
		handOver?.(session);
		onStarted?.();
		links.open({ kind: "workspace", workspace });
	};
	return (
		<AttachDrop to={composer}>
			<div className={styles.startBlock} data-new-space={place}>
				<div className={styles.startHead}>
					{/* As Pi's own block, so the switch moves nothing under the pointer. */}
					<PiMark size={52} />
					<Heading level={2}>{t("whatToRun")}</Heading>
					<span className={styles.startWhere}>
						<Text>{t("workOnIn", held.data.info.name)}</Text>
						<LocationPicker look="phrase" onChange={setLocation} takes="choice" value={shown} workspace={place} />
					</span>
					<ErrorLine text={refused} />
				</div>
				{asksModel ? <FirstLogin workspace={place} /> : null}
				<Composer
					draft={`start/${place}`}
					footer={
						<ModelPicker
							addProvidersAt={place}
							models={models}
							onChange={setPicked}
							value={model}
							variant="ghost"
						/>
					}
					location={shown?.kind === "folder" ? shown.location : null}
					ref={composer}
					send={send}
					where={where}
				/>
				<Text className={styles.startHint}>{t("spaceHint")}</Text>
			</div>
		</AttachDrop>
	);
}

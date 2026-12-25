// The questions' form, in the conversation under the agent's message and in the Inbox alike: options to press, a field
// for an answer of one's own, one Send. Send puts the answers into the conversation as the person's message, then closes
// the request with them, so the card shows what was picked.

import { Button, Field, Input, Stack, Text } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import { AgentConversation } from "@earendil-works/pi-roam/v1/sessions";
import { ErrorLine, type RequestFormProps, useAction, useHeld, useMessages } from "@earendil-works/pi-roam/v1/web";
import { useMainConversation } from "@earendil-works/pi-roam/v1/web/sessions";
import { useId } from "react";
import { messages } from "./messages.ts";
import { answered, answerText, type Picks, type Question, type QuestionsAsked } from "./questions.ts";
import styles from "./space.module.css";

type Props = RequestFormProps<Static<typeof QuestionsAsked.input>, Static<typeof QuestionsAsked.answer>>;

const NOTHING_READ = [] as const;
const NONE: Picks[number] = { picked: [], own: "" };

/** The form; the questions are always a session's own. */
export function QuestionsForm({ session, ...props }: Props) {
	return session === undefined ? null : <AskedIn {...props} session={session} />;
}

function AskedIn({
	request,
	session,
	input: { questions },
	mine,
	draft,
	setDraft,
	canAnswer,
	refreshing,
	pending,
	failed,
	answer,
}: Omit<Props, "session"> & { readonly session: NonNullable<Props["session"]> }) {
	const { t } = useMessages(messages);
	const action = useAction();
	const main = useMainConversation(session);
	const feed = useHeld(
		AgentConversation,
		main.kind === "ready" ? { session, conversation: main.main } : undefined,
		NOTHING_READ,
	);
	const sender = feed.kind === "ready" ? feed.held.can.send : undefined;
	const open = canAnswer || refreshing;
	const picks = (open ? draft?.picks : mine?.picks) ?? [];
	const change = (at: number, next: Picks[number]) =>
		setDraft({ picks: questions.map((_, each) => (each === at ? next : (picks[each] ?? NONE))) });
	const send = async () => {
		if (sender === undefined || !canAnswer) return;
		const value = { picks: questions.map((_, at) => picks[at] ?? NONE) };
		const sent = await action.run((ctx) =>
			// The request's own id: pressed again after a failure, the message still goes once.
			sender.submit({ parts: [answerText(questions, value.picks)], whenBusy: "steer", requestId: request }, ctx),
		);
		if (sent.kind === "done") await answer(value);
	};
	// Nothing to show of one closed without an answer here: the card says how it ended.
	if (!open && picks.length === 0) return null;
	return (
		<Stack align="stretch" gap="medium">
			{questions.map((question, at) => (
				<QuestionFields
					disabled={!open || action.pending || pending}
					// biome-ignore lint/suspicious/noArrayIndexKey: a request's questions never change.
					key={at}
					onChange={(next) => change(at, next)}
					pick={picks[at] ?? NONE}
					question={question}
				/>
			))}
			<ErrorLine text={action.error ?? (failed ? t("answerFailed") : undefined)} />
			{open ? (
				<Stack align="center" direction="row" gap="small">
					<Button
						data-space-answer=""
						disabled={!picks.some(answered) || sender === undefined || !canAnswer}
						onClick={() => void send()}
						pending={action.pending || pending}
					>
						{t("sendAnswer")}
					</Button>
					<Text className={styles.quiet}>{t("orWrite")}</Text>
				</Stack>
			) : null}
		</Stack>
	);
}

function QuestionFields({
	question: { question, options, several = false },
	pick,
	disabled,
	onChange,
}: {
	readonly question: Question;
	readonly pick: Picks[number];
	readonly disabled: boolean;
	readonly onChange: (next: Picks[number]) => void;
}) {
	const { t } = useMessages(messages);
	const name = useId();
	const press = (at: number) => {
		if (!several) return onChange({ picked: [at], own: "" });
		const picked = pick.picked.includes(at) ? pick.picked.filter((one) => one !== at) : [...pick.picked, at];
		onChange({ ...pick, picked: picked.sort((a, b) => a - b) });
	};
	return (
		<fieldset className={styles.question} data-space-question="" disabled={disabled}>
			<legend>{question}</legend>
			{options.map(({ label, description, recommended }, at) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: a question's options never change.
				<label className={styles.option} data-picked={pick.picked.includes(at) ? "" : undefined} key={at}>
					<input
						checked={pick.picked.includes(at)}
						name={name}
						onChange={() => press(at)}
						type={several ? "checkbox" : "radio"}
					/>
					<span>
						{label}
						{recommended === true ? <small className={styles.quiet}> · {t("recommended")}</small> : null}
						{description === undefined ? null : <small className={styles.optionNote}>{description}</small>}
					</span>
				</label>
			))}
			<Field.Root>
				<Input
					aria-label={`${t("ownAnswer")}: ${question}`}
					maxLength={4000}
					// An answer of one's own takes the place of a single pick, and stands beside several.
					onChange={(event) => onChange({ picked: several ? pick.picked : [], own: event.currentTarget.value })}
					placeholder={t("ownAnswer")}
					value={pick.own}
				/>
			</Field.Root>
		</fieldset>
	);
}

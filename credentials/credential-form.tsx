// The form of a credential request, in the conversation's card and the Inbox alike: a box per field, masked unless the
// field is plain. Save sends the values to the server once (`CredentialForm`), which keeps them and answers the request
// as the person; they are in this component's state only, never in the request's draft or answer.

import { Button, Field, Input, Stack, TextArea } from "@earendil-works/elanor-react";
import type { Static } from "@earendil-works/pi-roam/v1";
import {
	ErrorLine,
	type RequestFormProps,
	RowNote,
	useAction,
	useHeld,
	useMessages,
} from "@earendil-works/pi-roam/v1/web";
import { useState } from "react";
import type { CredentialField, CredentialRequest } from "./contract.ts";
import styles from "./credential-form.module.css";
import { messages } from "./messages.ts";
import { CredentialForm, VALUE_MAX } from "./own.ts";

type Props = RequestFormProps<Static<typeof CredentialRequest.input>, Static<typeof CredentialRequest.answer>>;

/** `CredentialForm` has no followed member: its method only. */
const NOTHING_READ = [] as const;

/** The form (see the file's head); nothing for someone who may not answer. */
export function CredentialRequestForm({ request, input, canAnswer, pending, refreshing, failed, decline }: Props) {
	const { t } = useMessages(messages);
	const answering = canAnswer || refreshing;
	const hold = useHeld(CredentialForm, answering ? {} : undefined, NOTHING_READ);
	const action = useAction();
	const [values, setValues] = useState<Readonly<Record<string, string>>>({});
	const [shown, setShown] = useState(false);
	if (!answering) return null;
	const form = hold.kind === "ready" ? hold.held.plain : undefined;
	const busy = pending || action.pending;
	const complete = input.fields.every(({ name }) => (values[name] ?? "") !== "");
	const save = async () => {
		if (form === undefined || !complete || busy || !canAnswer) return;
		const typed = input.fields.map(({ name }) => ({ name, value: values[name]! }));
		const done = await action.run((ctx) => form.save({ request, values: typed }, ctx));
		if (done.kind === "done") setValues({});
	};
	return (
		<form
			autoComplete="off"
			data-credential-form=""
			onSubmit={(event) => {
				event.preventDefault();
				void save();
			}}
		>
			<Stack align="stretch" gap="small">
				{input.fields.map((field) => (
					<ValueBox
						disabled={busy}
						field={field}
						key={field.name}
						onChange={(value) => setValues((before) => ({ ...before, [field.name]: value }))}
						shown={shown || field.plain === true}
						value={values[field.name] ?? ""}
					/>
				))}
				<RowNote>{t("kept", input.minutes)}</RowNote>
				<ErrorLine text={action.error ?? (failed ? t("declineFailed") : undefined)} />
				<Stack align="end">
					<Stack align="center" direction="row" gap="small" wrap="wrap">
						<Button hierarchy="tertiary" onClick={() => setShown(!shown)} type="button">
							{shown ? t("hide") : t("show")}
						</Button>
						<Button
							disabled={busy || !canAnswer}
							hierarchy="tertiary"
							onClick={() => void decline()}
							type="button"
						>
							{t("decline")}
						</Button>
						<Button disabled={!complete || !canAnswer || form === undefined} pending={busy} type="submit">
							{t("save")}
						</Button>
					</Stack>
				</Stack>
			</Stack>
		</form>
	);
}

/** One field's labelled box. */
function ValueBox({
	field,
	value,
	shown,
	disabled,
	onChange,
}: {
	readonly field: CredentialField;
	readonly value: string;
	readonly shown: boolean;
	readonly disabled: boolean;
	readonly onChange: (value: string) => void;
}) {
	const shared = { autoComplete: "off", disabled, maxLength: VALUE_MAX, spellCheck: false, value } as const;
	return (
		<Field.Root>
			<Field.Label>{field.label}</Field.Label>
			{field.multiline === true ? (
				<TextArea
					{...shared}
					className={shown ? undefined : styles.masked}
					onChange={(event) => onChange(event.currentTarget.value)}
					rows={4}
				/>
			) : (
				<Input
					{...shared}
					onChange={(event) => onChange(event.currentTarget.value)}
					type={shown ? "text" : "password"}
				/>
			)}
		</Field.Root>
	);
}

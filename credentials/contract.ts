// The credential tools kind (`vojtech.credentials.tools`: whether the session's agents get the tools, one switch each)
// and the request a person answers with a password or token. Data only: every facet imports it.

import { agentTool, arr, bool, int, obj, opt, participant, type Static, str } from "@earendil-works/pi-roam/v1";
import { toolSwitches } from "@earendil-works/pi-roam/v1/harness";
import { messages } from "./messages.ts";
import { credentialsPlugin } from "./plugin.ts";

/** The credential tools' switches, in the order Settings shows them. */
export const CREDENTIAL_SWITCHES = ["ask", "run", "list", "forget"] as const;

/** The credential tools: one switch per tool. */
export const CredentialToolsKind = credentialsPlugin.thing("tools", toolSwitches(CREDENTIAL_SWITCHES, "Credentials"));

/** The tools' names, as the agents' scripts call them (`vojtech__credentials__tools__ask`). */
export const ASK_TOOL = agentTool(CredentialToolsKind.name, "ask");
export const RUN_TOOL = agentTool(CredentialToolsKind.name, "run");
export const LIST_TOOL = agentTool(CredentialToolsKind.name, "list");
export const FORGET_TOOL = agentTool(CredentialToolsKind.name, "forget");

/** The environment variable a value is given to a command in. */
export const VariableName = str({ min: 1, max: 100, pattern: "^[A-Za-z_][A-Za-z0-9_]*$" });

/** How long a credential is kept when the agent doesn't say, and at most, in minutes. */
export const KEEP_MINUTES = 60;
export const KEEP_MINUTES_MAX = 24 * 60;

/** The most fields one request asks for. */
export const FIELDS_MAX = 8;

/** One value a person types: the variable it is given in, its label, and how the form takes it. */
export const CredentialField = obj({
	name: VariableName,
	label: str({ min: 1, max: 100 }),
	/** Shown as typed and not masked in outputs: a user name, an account id. */
	plain: opt(bool()),
	/** Takes several lines: a private key, a JSON key file. */
	multiline: opt(bool()),
});

/** One value a person types (see `CredentialField`). */
export type CredentialField = Static<typeof CredentialField>;

/**
 * Asks a person for a credential. The answer is empty: the values go from the form to the vault (`CredentialForm`), so
 * nothing the request stores, tells the agent or shows in the transcript holds them. The request's id is the
 * credential's.
 */
export const CredentialRequest = credentialsPlugin.request("credential", {
	version: 1,
	input: obj({
		fields: arr(CredentialField, { min: 1, max: FIELDS_MAX }),
		minutes: int({ min: 1, max: KEEP_MINUTES_MAX }),
	}),
	answer: obj({}),
	raisedBy: "agents",
	workerRaise: true,
	answeredBy: { atLeast: participant },
	title: messages.message("requestTitle"),
	describe: ({ fields }) => fields.map(({ label }) => label).join(", "),
	waiting: "Waiting for a person to enter a credential",
});
